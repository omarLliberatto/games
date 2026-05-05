import { isIP } from 'node:net';

import {
  Body,
  Controller,
  Get,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
  Logger,
  Param,
  Delete,
  ParseUUIDPipe,
  HttpCode,
  HttpStatus,
  Header,
  Res,
  ValidationPipe,
  BadRequestException,
} from '@nestjs/common';
import { ClientType } from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';
import { ApiHeader, ApiResponse, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { Request, Response } from 'express';

import { GamesService } from './games.service';
import {
  getClientDeviceContext,
  getRestrictionDeviceType,
} from '@common/utils/client-device-type';

import { GameListDto } from './dtos/game.response';
import { LaunchGameDto, LaunchGameResponseDto } from './dtos/launch-game.dto';
import { PaginatedGamesDto } from './dtos/paginated-games.dto';
import { createPaginatedResponseDto } from '@common/types/pagination.types';
import { GetCategoriesListDto } from './dtos/get-categories-list.dto';
import { CategoriesListResponse } from './dtos/categories-list.response';

import { JwtGuard } from 'src/auth/guards/jwt-auth.guard';
import { CreatePlayerGameRestrictionDto } from './dtos/create-player-game-restriction.dto';
import { CreatePlayerProducerRestrictionDto } from './dtos/create-player-producer-restriction.dto';
import { CreatePlayerFavoriteGameDto } from './dtos/create-player-favorite-game.dto';
import { CreateFeaturedGameDto } from './dtos/create-featured-game.dto copy';
import { GetPlayerTransactionsDto } from './dtos/get-player-transactions.dto';
import { GetPlayerPromoTransactionsDto } from './dtos/get-player-promo-transactions.dto';
import { GetPlayerGameSessionsDto } from './dtos/get-player-game-sessions.dto';
import { ReorderFeaturedGamesDto } from './dtos/reorder-featured-games.dto';
import { GetLastPlayedGamesDto } from './dtos/get-last-played-games.dto';
import { RolloverMetadataRequestDto } from './dtos/rollover-metadata.dto';
import {
  CurrentPlayer,
  Public,
  RequireAuthorizer,
  getTenantIdFromRequest,
} from 'src/submodules/sm-play-common';
import { ApiKeyGuard } from 'src/auth/guards/api-key.guard';
import {
  RequireKycLevelOneCheck,
  SkipPlayerBlockedGuard,
} from '@common/decorators/skip-player-blocked-guard.decorator';

const PaginatedGamesResponse = createPaginatedResponseDto(GameListDto);

@Controller()
@RequireAuthorizer('USERS')
@ApiTags('Games')
export class GamesController {
  private readonly logger = new Logger(GamesController.name);
  constructor(private gamesService: GamesService) {}

  private extractIp(req: any): string | null {
    const forwardedIp = this.extractIpFromForwardedHeader(
      req.headers?.forwarded,
    );
    if (forwardedIp) return forwardedIp;

    const forwardedFor = req.headers?.['x-forwarded-for'];
    const ipFromHeader = Array.isArray(forwardedFor)
      ? forwardedFor[0]
      : forwardedFor?.split(',')[0]?.trim();
    return ipFromHeader || req.ip || req.socket?.remoteAddress || null;
  }

  private extractIpFromForwardedHeader(
    forwarded: string | string[] | undefined,
  ) {
    const value = Array.isArray(forwarded) ? forwarded[0] : forwarded;
    if (!value) return null;

    const firstForwardedEntry = value.split(',')[0];
    const forParameter = firstForwardedEntry
      .split(';')
      .map((part) => part.trim())
      .find((part) => part.toLowerCase().startsWith('for='));

    if (!forParameter) return null;

    const ip = this.normalizeForwardedForValue(forParameter.slice(4));

    return ip && isIP(ip) ? ip : null;
  }

  private normalizeForwardedForValue(value: string) {
    const normalized = value.trim().replace(/^"|"$/g, '');
    if (!normalized || normalized.toLowerCase() === 'unknown') return null;

    const ipv6Match = normalized.match(/^\[([^\]]+)\](?::\d+)?$/);
    if (ipv6Match) return ipv6Match[1];

    const ipv4WithPortMatch = normalized.match(/^(\d+\.\d+\.\d+\.\d+):\d+$/);
    if (ipv4WithPortMatch) return ipv4WithPortMatch[1];

    return normalized;
  }

  private getIpHeaderCandidates(request: Request) {
    return {
      forwarded: request.headers.forwarded,
      trueClientIp: request.headers['true-client-ip'],
      xClientIp: request.headers['x-client-ip'],
      xEnvoyExternalAddress: request.headers['x-envoy-external-address'],
      xForwardedFor: request.headers['x-forwarded-for'],
      xOriginalForwardedFor: request.headers['x-original-forwarded-for'],
      xRealIp: request.headers['x-real-ip'],
    };
  }

  private getSanitizedHeaders(headers: Request['headers']) {
    return Object.fromEntries(
      Object.entries(headers)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, value]) => [
          key,
          this.isSensitiveHeader(key) ? '[REDACTED]' : value,
        ]),
    );
  }

  private isSensitiveHeader(header: string) {
    const normalized = header.toLowerCase();

    return (
      normalized === 'authorization' ||
      normalized === 'cookie' ||
      normalized === 'set-cookie' ||
      normalized === 'x-api-key' ||
      normalized === 'x-internal-secret' ||
      normalized === 'x-player-data' ||
      normalized === 'x-user-data' ||
      normalized === 'x-user-permissions' ||
      normalized.includes('secret') ||
      normalized.includes('token')
    );
  }

  private resolveActor(req: any): string {
    return (
      req.user?.email ||
      req.user?.username ||
      req.user?.userId ||
      req.user?.id ||
      'unknown'
    );
  }

  private resolvePlayerId(request: Request): string {
    const playerId = request.player?.id;

    if (!playerId) {
      throw new BadRequestException('x-player-data header is required');
    }

    return playerId;
  }

  @Get('internal/games/search')
  @Public()
  @UseGuards(ApiKeyGuard)
  @ApiHeader({ name: 'x-internal-secret', required: true })
  @ApiResponse({ status: 200 })
  internalSearch(@Query('term') term: string) {
    this.logger.log(`[Internal Search] Buscando juegos con término: ${term}`);
    return this.gamesService.searchInternal(term);
  }

  @Get('internal/games/producers')
  @Public()
  @UseGuards(ApiKeyGuard)
  @ApiHeader({ name: 'x-internal-secret', required: true })
  @ApiResponse({ status: 200 })
  internalGetProducers() {
    this.logger.log(`[Internal Search] Buscando lista de productores`);
    return this.gamesService.getProducers();
  }

  @Get('games')
  @Public()
  @SkipPlayerBlockedGuard()
  @ApiResponse({ status: 200, type: PaginatedGamesResponse })
  findAll(
    @Query() params: PaginatedGamesDto,
    @Req() request: Request,
    @Query('tenantId') tenantIdHeader?: string,
    @CurrentPlayer() player?: { id: string },
  ) {
    const tenantId = getTenantIdFromRequest(request) || tenantIdHeader;
    const deviceType = getRestrictionDeviceType(request, 'games.findAll');

    return this.gamesService.findAll(params, deviceType, tenantId, player?.id);
  }

  @Get('games/categories')
  @Public()
  @ApiResponse({ status: 200, type: [CategoriesListResponse] })
  getCategories(@Query() params: GetCategoriesListDto) {
    return this.gamesService.getCategories(params);
  }

  @Post('games/rollover-metadata')
  @Public()
  @SkipPlayerBlockedGuard()
  @ApiResponse({ status: 200 })
  getRolloverMetadata(@Body() body: RolloverMetadataRequestDto) {
    return this.gamesService.getRolloverMetadata(body);
  }

  // ▼▼▼ NUEVA RUTA: Debe ir ANTES de :gameId para evitar conflicto de UUID ▼▼▼
  @Get('games/featured')
  @Public()
  @SkipPlayerBlockedGuard()
  @ApiResponse({ status: 200 })
  getFeatured(
    @Query('tenantId') tenantId: string,
    @Req() request: Request,
    @CurrentPlayer() player?: { id: string },
  ) {
    const deviceType = getRestrictionDeviceType(request, 'games.featured');
    return this.gamesService.getFeaturedGames(tenantId, deviceType, player?.id);
  }
  // ▲▲▲ ----------------------------------------------------------------- ▲▲▲

  @Get('games/:gameId')
  @Public()
  @SkipPlayerBlockedGuard()
  @ApiResponse({ status: 200, type: GameListDto })
  @ApiResponse({ status: 404, description: 'Game not found' })
  getGameById(
    @Param('gameId', new ParseUUIDPipe()) gameId: string,
    @Req() request: Request,
    @Query('tenantId') tenantIdHeader?: string,
    @CurrentPlayer() player?: { id: string },
  ) {
    const tenantId = getTenantIdFromRequest(request) || tenantIdHeader;
    const deviceType = getRestrictionDeviceType(request, 'games.findById');

    return this.gamesService.findById(gameId, tenantId, deviceType, player?.id);
  }

  @RequireAuthorizer('PLAYERS')
  @Post('games/launch')
  @Header(
    'Cache-Control',
    'no-store, no-cache, must-revalidate, proxy-revalidate',
  )
  @Header('Pragma', 'no-cache')
  @Header('Expires', '0')
  @ApiResponse({ status: 200, type: LaunchGameResponseDto })
  @RequireKycLevelOneCheck()
  launchGame(@Body() body: LaunchGameDto, @Req() request: Request) {
    const playerIp = this.extractIp(request) || request.ip;
    const { clientType, restrictionDeviceType } = getClientDeviceContext(
      request,
      'games.launch',
    );
    const tenantId = getTenantIdFromRequest(request);

    if (!tenantId) {
      throw new BadRequestException('x-tenant-id header is required');
    }

    const playerId = this.resolvePlayerId(request);

    this.logger.log(
      `[LAUNCH] controller request ${JSON.stringify({
        gameId: body.gameId,
        tenantId,
        playerId,
        locale: body.locale,
        requestIp: request.ip,
        forwardedFor: request.headers['x-forwarded-for'],
        playerIp,
        ipHeaders: this.getIpHeaderCandidates(request),
        headers: this.getSanitizedHeaders(request.headers),
        clientType,
        restrictionDeviceType,
      })}`,
    );

    return this.gamesService.getRealLauncher(
      {
        clientType,
        playerIp,
        gameId: body.gameId,
        playerId,
        locale: body.locale,
        restrictionDeviceType,
      },
      tenantId,
    );
  }

  @Post('internal/games/launch')
  @Public()
  @UseGuards(ApiKeyGuard)
  @ApiHeader({ name: 'x-internal-secret', required: true })
  @Header(
    'Cache-Control',
    'no-store, no-cache, must-revalidate, proxy-revalidate',
  )
  @Header('Pragma', 'no-cache')
  @Header('Expires', '0')
  async launchGameInternal(
    @Body()
    body: {
      gameId: string;
      playerId: string;
      tenantId?: string;
      ip?: string;
      playerIp?: string;
      clientType?: ClientType;
      locale?: string;
    },
    @Query('tenantId') tenantIdQuery?: string,
  ) {
    const tenantId = body.tenantId || tenantIdQuery;
    if (!tenantId) {
      throw new BadRequestException('tenantId is required');
    }

    const response = (await this.gamesService.getRealLauncher(
      {
        clientType: body.clientType || ClientType.desktop,
        playerIp: body.playerIp || body.ip || '127.0.0.1',
        gameId: body.gameId,
        playerId: body.playerId,
        locale: body.locale,
        restrictionDeviceType:
          body.clientType === ClientType.mobile ? 'mobile' : 'desktop',
      },
      tenantId,
    )) as { launch_url?: string; launchUrl?: string };

    return {
      launchUrl: response.launchUrl || response.launch_url,
    };
  }

  @Get('games/players/:playerId/transactions')
  @UseGuards(JwtGuard)
  @ApiSecurity('x-authorizer')
  getPlayerTransactions(
    @Param('playerId', new ParseUUIDPipe()) playerId: string,
    @Query('tenantId') tenantId: string,
    @Query() filters: GetPlayerTransactionsDto,
  ) {
    return this.gamesService.getPlayerTransactions(playerId, tenantId, filters);
  }

  @Get('games/players/:playerId/transactions/export/csv')
  @UseGuards(JwtGuard)
  @ApiSecurity('x-authorizer')
  async exportPlayerTransactionsCsv(
    @Param('playerId', new ParseUUIDPipe()) playerId: string,
    @Query('tenantId') tenantId: string,
    @Query() filters: GetPlayerTransactionsDto,
    @Res() res: Response,
  ) {
    return this.sendPlayerTransactionsCsv(playerId, tenantId, filters, res);
  }

  @Get('games/players/:playerId/transactions/export-csv')
  @UseGuards(JwtGuard)
  @ApiSecurity('x-authorizer')
  async exportPlayerTransactionsCsvLegacy(
    @Param('playerId', new ParseUUIDPipe()) playerId: string,
    @Query('tenantId') tenantId: string,
    @Query() filters: GetPlayerTransactionsDto,
    @Res() res: Response,
  ) {
    return this.sendPlayerTransactionsCsv(playerId, tenantId, filters, res);
  }

  private async sendPlayerTransactionsCsv(
    playerId: string,
    tenantId: string,
    filters: GetPlayerTransactionsDto,
    res: Response,
  ) {
    const transactions = await this.gamesService.getPlayerTransactionsExport(
      playerId,
      tenantId,
      filters,
    );
    const csv = this.generatePlayerTransactionsCsv(transactions, tenantId);
    const filename = this.buildDatedExportFilename(
      `player-casino-transactions-${playerId}`,
      new Date(),
    );
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(csv);
  }

  @Get('games/players/:playerId/game-sessions')
  getPlayerGameSessions(
    @Param('playerId', new ParseUUIDPipe()) playerId: string,
    @Query('tenantId') tenantId: string,
    @Query() filters: GetPlayerGameSessionsDto,
  ) {
    return this.gamesService.getPlayerGameSessions(playerId, tenantId, filters);
  }

  @Get('games/players/:playerId/last-played')
  @RequireAuthorizer('PLAYERS')
  @SkipPlayerBlockedGuard()
  @ApiSecurity('x-authorizer')
  @ApiResponse({
    status: 200,
    description: 'Returns the last games played by the player',
  })
  getLastPlayedGames(
    @Param('playerId', new ParseUUIDPipe()) playerId: string,
    @Query('tenantId') tenantId: string,
    @Query() filters: GetLastPlayedGamesDto,
    @Req() request: Request,
  ) {
    playerId = this.resolvePlayerId(request);
    const deviceType = getRestrictionDeviceType(request, 'games.lastPlayed');
    return this.gamesService.getLastPlayedGames(
      playerId,
      tenantId,
      filters,
      deviceType,
    );
  }

  @Get('games/players/:playerId/game-sessions/export-csv')
  @Header('Content-Type', 'text/csv')
  async exportPlayerGameSessionsCsv(
    @Param('playerId', new ParseUUIDPipe()) playerId: string,
    @Query('tenantId') tenantId: string,
    @Query() filters: GetPlayerGameSessionsDto,
    @Req() request: Request,
    @Res() res: Response,
  ) {
    const hasLimit = Object.prototype.hasOwnProperty.call(
      request.query,
      'limit',
    );
    const hasPage = Object.prototype.hasOwnProperty.call(request.query, 'page');
    const exportFilters: GetPlayerGameSessionsDto = {
      ...filters,
      page: hasPage ? filters.page : 1,
      limit: hasLimit ? filters.limit : 1000,
    };
    const sessions = await this.gamesService.getPlayerGameSessionsExport(
      playerId,
      tenantId,
      exportFilters,
    );
    const csv = this.generatePlayerGameSessionsCsv(sessions);
    const filename = this.buildExportFilename(
      `player-${playerId}-game-sessions`,
      exportFilters.dateFrom,
      exportFilters.dateTo,
    );
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(csv);
  }

  @Get('games/players/:playerId/promo-transactions')
  @UseGuards(JwtGuard)
  @ApiSecurity('x-authorizer')
  getPlayerPromoTransactions(
    @Param('playerId', new ParseUUIDPipe()) playerId: string,
    @Query('tenantId') tenantId: string,
    @Query() filters: GetPlayerPromoTransactionsDto,
  ) {
    return this.gamesService.getPlayerPromoTransactions(
      playerId,
      tenantId,
      filters,
    );
  }

  @Get('games/players/:playerId/promo-transactions/export-csv')
  @Header('Content-Type', 'text/csv')
  async exportPlayerPromoTransactionsCsv(
    @Param('playerId', new ParseUUIDPipe()) playerId: string,
    @Query('tenantId') tenantId: string,
    @Query() filters: GetPlayerPromoTransactionsDto,
    @Req() request: Request,
    @Res() res: Response,
  ) {
    const hasLimit = Object.prototype.hasOwnProperty.call(
      request.query,
      'limit',
    );
    const hasPage = Object.prototype.hasOwnProperty.call(request.query, 'page');
    const exportFilters: GetPlayerPromoTransactionsDto = {
      ...filters,
      page: hasPage ? filters.page : 1,
      limit: hasLimit ? filters.limit : 1000,
    };
    const transactions =
      await this.gamesService.getPlayerPromoTransactionsExport(
        playerId,
        tenantId,
        exportFilters,
      );
    const csv = this.generatePlayerPromoTransactionsCsv(transactions);
    const filename = this.buildExportFilename(
      `player-${playerId}-promo-transactions`,
      exportFilters.dateFrom,
      exportFilters.dateTo,
    );
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(csv);
  }

  @Get('internal/games/players/:playerId/transactions')
  @Public()
  @UseGuards(ApiKeyGuard)
  @ApiHeader({ name: 'x-internal-secret', required: true })
  getPlayerTransactionsInternal(
    @Param('playerId', new ParseUUIDPipe()) playerId: string,
    @Query('tenantId') tenantId: string,
    @Query() filters: GetPlayerTransactionsDto,
  ) {
    return this.gamesService.getPlayerTransactions(playerId, tenantId, filters);
  }

  @Get('internal/games/players/:playerId/transactions/export-csv')
  @Public()
  @UseGuards(ApiKeyGuard)
  @ApiHeader({ name: 'x-internal-secret', required: true })
  async exportPlayerTransactionsCsvInternal(
    @Param('playerId', new ParseUUIDPipe()) playerId: string,
    @Query('tenantId') tenantId: string,
    @Query() filters: GetPlayerTransactionsDto,
    @Res() res: Response,
  ) {
    return this.sendPlayerTransactionsCsv(playerId, tenantId, filters, res);
  }

  @Get('internal/games/players/:playerId/game-sessions/export-csv')
  @Public()
  @UseGuards(ApiKeyGuard)
  @ApiHeader({ name: 'x-internal-secret', required: true })
  @Header('Content-Type', 'text/csv')
  async exportPlayerGameSessionsCsvInternal(
    @Param('playerId', new ParseUUIDPipe()) playerId: string,
    @Query('tenantId') tenantId: string,
    @Query() filters: GetPlayerGameSessionsDto,
    @Req() request: Request,
    @Res() res: Response,
  ) {
    return this.exportPlayerGameSessionsCsv(playerId, tenantId, filters, request, res);
  }

  @Get('internal/games/players/:playerId/promo-transactions')
  @Public()
  @UseGuards(ApiKeyGuard)
  @ApiHeader({ name: 'x-internal-secret', required: true })
  getPlayerPromoTransactionsInternal(
    @Param('playerId', new ParseUUIDPipe()) playerId: string,
    @Query('tenantId') tenantId: string,
    @Query() filters: GetPlayerPromoTransactionsDto,
  ) {
    return this.gamesService.getPlayerPromoTransactions(
      playerId,
      tenantId,
      filters,
    );
  }

  @Get('internal/games/players/:playerId/promo-transactions/export-csv')
  @Public()
  @UseGuards(ApiKeyGuard)
  @ApiHeader({ name: 'x-internal-secret', required: true })
  @Header('Content-Type', 'text/csv')
  async exportPlayerPromoTransactionsCsvInternal(
    @Param('playerId', new ParseUUIDPipe()) playerId: string,
    @Query('tenantId') tenantId: string,
    @Query() filters: GetPlayerPromoTransactionsDto,
    @Req() request: Request,
    @Res() res: Response,
  ) {
    return this.exportPlayerPromoTransactionsCsv(playerId, tenantId, filters, request, res);
  }

  // --- Endpoints CRUD para Restricciones de Jugador (Internos) ---

  @Get('internal/games/players/:playerId/restrictions/games')
  @Public()
  @UseGuards(ApiKeyGuard)
  @ApiHeader({ name: 'x-internal-secret', required: true })
  getPlayerGameRestrictions(
    @Param('playerId', new ParseUUIDPipe()) playerId: string,
    @Query('tenantId', new ParseUUIDPipe()) tenantId: string,
  ) {
    return this.gamesService.getPlayerGameRestrictions(playerId, tenantId);
  }

  @Post('internal/games/players/restrictions/games')
  @Public()
  @UseGuards(ApiKeyGuard)
  @ApiHeader({ name: 'x-internal-secret', required: true })
  @HttpCode(HttpStatus.CREATED)
  addPlayerGameRestriction(
    @Body(new ValidationPipe()) dto: CreatePlayerGameRestrictionDto,
  ) {
    this.logger.log(
      `[addPlayerGameRestriction] Recibido DTO: ${JSON.stringify(dto)}`,
    );
    return this.gamesService.addPlayerGameRestriction(dto);
  }

  @Delete('internal/games/players/restrictions/games/:restrictionId')
  @Public()
  @UseGuards(ApiKeyGuard)
  @ApiHeader({ name: 'x-internal-secret', required: true })
  @HttpCode(HttpStatus.NO_CONTENT)
  removePlayerGameRestriction(
    @Param('restrictionId', new ParseUUIDPipe()) restrictionId: string,
  ) {
    return this.gamesService.removePlayerGameRestriction(restrictionId);
  }

  @Get('internal/games/players/:playerId/restrictions/producers')
  @Public()
  @UseGuards(ApiKeyGuard)
  @ApiHeader({ name: 'x-internal-secret', required: true })
  getPlayerProducerRestrictions(
    @Param('playerId', new ParseUUIDPipe()) playerId: string,
    @Query('tenantId', new ParseUUIDPipe()) tenantId: string,
  ) {
    return this.gamesService.getPlayerProducerRestrictions(playerId, tenantId);
  }

  @Post('internal/games/players/restrictions/producers')
  @Public()
  @UseGuards(ApiKeyGuard)
  @ApiHeader({ name: 'x-internal-secret', required: true })
  @HttpCode(HttpStatus.CREATED)
  addPlayerProducerRestriction(
    @Body(new ValidationPipe()) dto: CreatePlayerProducerRestrictionDto,
  ) {
    return this.gamesService.addPlayerProducerRestriction(dto);
  }

  @Delete('internal/games/players/restrictions/producers/:restrictionId')
  @Public()
  @UseGuards(ApiKeyGuard)
  @ApiHeader({ name: 'x-internal-secret', required: true })
  @HttpCode(HttpStatus.NO_CONTENT)
  removePlayerProducerRestriction(
    @Param('restrictionId', new ParseUUIDPipe()) restrictionId: string,
  ) {
    return this.gamesService.removePlayerProducerRestriction(restrictionId);
  }

  // --- Endpoints CRUD para Juegos favoritos de Jugador ---
  @Get('games/players/:playerId/favorite/games')
  @RequireAuthorizer('PLAYERS')
  @SkipPlayerBlockedGuard()
  @ApiSecurity('x-authorizer')
  getPlayerFavoriteGames(
    @Param('playerId', new ParseUUIDPipe()) playerId: string,
    @Req() request: Request,
  ) {
    playerId = this.resolvePlayerId(request);
    const tenantId = getTenantIdFromRequest(request);
    const deviceType = getRestrictionDeviceType(request, 'games.favoriteGames');
    return this.gamesService.getPlayerFavoriteGames(
      playerId,
      deviceType,
      tenantId,
    );
  }

  @Get('games/players/favorite/games/:favoriteGameId')
  @RequireAuthorizer('PLAYERS')
  @SkipPlayerBlockedGuard()
  @ApiSecurity('x-authorizer')
  getPlayerFavoriteGame(
    @Param('favoriteGameId', new ParseUUIDPipe()) favoriteGameId: string,
    @Req() request: Request,
  ) {
    this.resolvePlayerId(request);
    const tenantId = getTenantIdFromRequest(request);
    return this.gamesService.getPlayerFavoriteGame(favoriteGameId, tenantId);
  }

  @Post('games/players/favorite/games')
  @RequireAuthorizer('PLAYERS')
  @HttpCode(HttpStatus.CREATED)
  addPlayerFavoriteGame(
    @Body(new ValidationPipe()) dto: CreatePlayerFavoriteGameDto,
    @Req() request: Request,
  ) {
    return this.gamesService.addPlayerFavoriteGame({
      ...dto,
      playerId: this.resolvePlayerId(request),
    });
  }

  @Delete('games/players/favorite/games/:favoriteGameId')
  @RequireAuthorizer('PLAYERS')
  @HttpCode(HttpStatus.NO_CONTENT)
  removePlayerFavoriteGame(
    @Param('favoriteGameId', new ParseUUIDPipe()) favoriteGameId: string,
    @Req() request: Request,
  ) {
    this.resolvePlayerId(request);
    return this.gamesService.removePlayerFavoriteGame(favoriteGameId);
  }

  // --- Endpoints CRUD para Juegos destacados de casino (Backoffice / Gestión) ---
  // NOTA: Mantuve estos endpoints "tenants/..." por si los usas para el panel de administración
  @Get('games/tenants/:tenantId/featured/games')
  @UseGuards(JwtGuard)
  @SkipPlayerBlockedGuard()
  @ApiSecurity('x-authorizer')
  getFeaturedGamesManagement(
    @Param('tenantId', new ParseUUIDPipe()) tenantId: string,
    @Req() request: Request,
  ) {
    const deviceType = getRestrictionDeviceType(
      request,
      'games.featuredManagement',
    );
    return this.gamesService.getFeaturedGames(tenantId, deviceType);
  }

  @Get('games/tenants/featured/games/:featuredGameId')
  @UseGuards(JwtGuard)
  @SkipPlayerBlockedGuard()
  @ApiSecurity('x-authorizer')
  getFeaturedGame(
    @Param('featuredGameId', new ParseUUIDPipe()) featuredGameId: string,
    @Req() request: Request,
  ) {
    const tenantId = request.user?.tenantId || request.user?.tenant_id;
    return this.gamesService.getFeaturedGame(featuredGameId, tenantId);
  }

  @Post('games/tenants/featured/games')
  @UseGuards(JwtGuard)
  @ApiSecurity('x-authorizer')
  @HttpCode(HttpStatus.CREATED)
  addFeatureGame(
    @Body(new ValidationPipe()) dto: CreateFeaturedGameDto,
    @Req() req: Request,
  ) {
    return this.gamesService.addFeaturedGame(
      dto,
      this.resolveActor(req),
      this.extractIp(req),
    );
  }

  @Patch('games/tenants/:tenantId/featured/games/order')
  @UseGuards(JwtGuard)
  @ApiSecurity('x-authorizer')
  reorderFeaturedGames(
    @Param('tenantId', new ParseUUIDPipe()) tenantId: string,
    @Body(new ValidationPipe()) dto: ReorderFeaturedGamesDto,
    @Req() req: Request,
  ) {
    return this.gamesService.reorderFeaturedGames(
      tenantId,
      dto,
      this.resolveActor(req),
      this.extractIp(req),
    );
  }

  @Delete('games/tenants/featured/games/:featuredGameId')
  @UseGuards(JwtGuard)
  @ApiSecurity('x-authorizer')
  @HttpCode(HttpStatus.NO_CONTENT)
  removeFeaturedGame(
    @Param('featuredGameId', new ParseUUIDPipe()) featuredGameId: string,
    @Req() req: Request,
  ) {
    return this.gamesService.removeFeaturedGame(
      featuredGameId,
      this.resolveActor(req),
      this.extractIp(req),
    );
  }

  @Get('games/tenants/:tenantId/featured-public')
  @Public()
  @SkipPlayerBlockedGuard()
  @ApiResponse({ status: 200 })
  getPublicFeaturedGames(
    @Param('tenantId', new ParseUUIDPipe()) tenantId: string,
    @Query('device') device?: string,
    @CurrentPlayer() player?: { id: string },
  ) {
    return this.gamesService.getPublicFeaturedGames(tenantId, device, player?.id);
  }

  private generatePlayerTransactionsCsv(
    transactions: any[],
    tenantId: string,
  ): string {
    const headers = [
      'Fecha/Hora',
      'Tenant',
      'Juego',
      'Apuesta',
      'Ganancia total',
      'Ganancias',
      'Saldo Antes',
      'Saldo despues',
      'Moneda',
    ];

    const rows = transactions.map((transaction) => [
      this.formatCsvDateTime(transaction.createdAt),
      tenantId,
      transaction.game?.title,
      this.toDecimal(transaction.betAmount).toString(),
      this.getCasinoTransactionTotalWin(transaction),
      this.getCasinoTransactionNetWin(transaction),
      this.toDecimal(transaction.balanceBefore).toString(),
      this.toDecimal(transaction.balanceAfter).toString(),
      transaction.currency ?? '',
    ]);

    return this.buildCsv(headers, rows);
  }

  private generatePlayerPromoTransactionsCsv(transactions: any[]): string {
    const headers = [
      'ID',
      'Fecha',
      'Tipo',
      'Evento',
      'Monto',
      'Ganancia',
      'Detalles',
      'Estado',
    ];

    const rows = transactions.map((transaction) => [
      transaction.id,
      this.formatCsvDateTime(transaction.processedAt),
      transaction.type,
      this.formatPromoEvent(transaction.eventType, transaction.eventId),
      transaction.amount,
      transaction.gain,
      transaction.prizeDetails ?? transaction.details,
      transaction.status,
    ]);

    return this.buildCsv(headers, rows);
  }

  private generatePlayerGameSessionsCsv(sessions: any[]): string {
    const headers = [
      'Fecha',
      'Juego',
      'Categoria',
      'Productor',
      'Dispositivo',
      'Pais',
      'IP',
      'Session ID',
      'Player ID',
      'Tenant ID',
      'Game ID',
      'Wallet Tipo',
    ];

    const rows = sessions.map((session) => [
      session.createdAt,
      session.game?.title,
      session.game?.category,
      session.game?.producerName,
      session.clientType,
      session.playerCountry,
      session.playerIp,
      session.id,
      session.playerId,
      session.tenantId,
      session.gameId,
      session.walletType,
    ]);

    return this.buildCsv(headers, rows);
  }

  private buildCsv(headers: string[], rows: Array<Array<unknown>>): string {
    const csvRows = rows.map((row) =>
      row.map((value) => this.escapeCsv(this.formatCsvValue(value))).join(','),
    );
    return [headers.join(','), ...csvRows].join('\n');
  }

  private formatCsvDateTime(value: unknown): string {
    if (!value) return '';
    const date = value instanceof Date ? value : new Date(String(value));
    if (Number.isNaN(date.getTime())) return '';
    const day = String(date.getUTCDate()).padStart(2, '0');
    const month = String(date.getUTCMonth() + 1).padStart(2, '0');
    const year = String(date.getUTCFullYear());
    const hours = String(date.getUTCHours()).padStart(2, '0');
    const minutes = String(date.getUTCMinutes()).padStart(2, '0');
    return `${day}/${month}/${year} ${hours}:${minutes}`;
  }

  private formatPromoEvent(eventType?: string, eventId?: string): string {
    if (!eventType && !eventId) return '';
    if (eventType && eventId) {
      return `${eventType} (${eventId})`;
    }
    return eventType ?? eventId ?? '';
  }

  private formatCsvValue(value: unknown): string {
    if (value === null || value === undefined) return '';
    if (value instanceof Date) return value.toISOString();
    if (typeof value === 'object') return JSON.stringify(value);
    return String(value);
  }

  private getCasinoTransactionTotalWin(transaction: {
    jackpotAmount?: unknown;
    type?: string;
    winAmount?: unknown;
  }): string {
    if (transaction.type !== 'WIN') {
      return '0';
    }

    return this.toDecimal(transaction.winAmount)
      .plus(this.toDecimal(transaction.jackpotAmount))
      .toString();
  }

  private getCasinoTransactionNetWin(transaction: {
    betAmount?: unknown;
    type?: string;
    winAmount?: unknown;
  }): string {
    if (transaction.type === 'WIN') {
      return this.toDecimal(transaction.winAmount).toString();
    }

    return this.toDecimal(transaction.betAmount).negated().toString();
  }

  private toDecimal(value: unknown): Decimal {
    if (value === null || value === undefined || value === '') {
      return new Decimal(0);
    }

    if (value instanceof Decimal) {
      return value;
    }

    if (
      typeof value === 'object' &&
      value !== null &&
      'toString' in value &&
      typeof value.toString === 'function'
    ) {
      return new Decimal(value.toString());
    }

    return new Decimal(String(value));
  }

  private escapeCsv(value: string): string {
    if (value.includes(',') || value.includes('"') || value.includes('\n')) {
      return `"${value.replace(/"/g, '""')}"`;
    }
    return value;
  }

  private buildExportFilename(
    prefix: string,
    dateFrom?: Date,
    dateTo?: Date,
  ): string {
    const from = this.formatFilenameDate(dateFrom);
    const to = this.formatFilenameDate(dateTo);
    if (from === 'all' && to === 'all') {
      return `${prefix}-all.csv`;
    }
    return `${prefix}-${from}-to-${to}.csv`;
  }

  private buildDatedExportFilename(prefix: string, date: Date): string {
    return `${prefix}-${this.formatFilenameDate(date)}.csv`;
  }

  private formatFilenameDate(value?: Date): string {
    if (!value) return 'all';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return 'all';
    return date.toISOString().slice(0, 10);
  }
}
