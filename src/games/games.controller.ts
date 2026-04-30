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
  Headers,
  Delete,
  ParseUUIDPipe,
  HttpCode,
  HttpStatus,
  Header,
  Res,
  ValidationPipe,
} from '@nestjs/common';
import { Decimal } from '@prisma/client/runtime/library';
import { ApiResponse, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { Request, Response } from 'express';
import * as jwt from 'jsonwebtoken';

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
import { Public } from 'src/submodules/sm-play-common';
import {
  RequireKycLevelOneCheck,
  SkipPlayerBlockedGuard,
} from '@common/decorators/skip-player-blocked-guard.decorator';

const PaginatedGamesResponse = createPaginatedResponseDto(GameListDto);

@Controller('games')
@Public()
@ApiTags('Games')
export class GamesController {
  private readonly logger = new Logger(GamesController.name);
  constructor(private gamesService: GamesService) {}

  private extractIp(req: any): string | null {
    const forwardedFor = req.headers?.['x-forwarded-for'];
    const ipFromHeader = Array.isArray(forwardedFor)
      ? forwardedFor[0]
      : forwardedFor?.split(',')[0]?.trim();
    return ipFromHeader || req.ip || req.socket?.remoteAddress || null;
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

  @Get('internal/search')
  @ApiResponse({ status: 200 })
  internalSearch(@Query('term') term: string) {
    this.logger.log(`[Internal Search] Buscando juegos con término: ${term}`);
    return this.gamesService.searchInternal(term);
  }

  @Get('internal/producers')
  @ApiResponse({ status: 200 })
  internalGetProducers() {
    this.logger.log(`[Internal Search] Buscando lista de productores`);
    return this.gamesService.getProducers();
  }

  @Get()
  @Public()
  @SkipPlayerBlockedGuard()
  @ApiResponse({ status: 200, type: PaginatedGamesResponse })
  findAll(
    @Query() params: PaginatedGamesDto,
    @Req() request: Request,
    @Headers('x-tenant-id') tenantIdHeader?: string,
    @Headers('authorization') bearerToken?: string,
  ) {
    let playerId: string | undefined;

    if (bearerToken) {
      const token = bearerToken.replace('Bearer ', '');
      const payload = jwt.decode(token) as { sub: string };
      playerId = payload?.sub;
    }

    // Prioridad: Tenant del usuario autenticado (si hay guard) > Header explicito > undefined
    const tenantId = request.user?.tenantId || tenantIdHeader;
    const deviceType = getRestrictionDeviceType(request, 'games.findAll');

    return this.gamesService.findAll(params, deviceType, tenantId, playerId);
  }

  @Get('categories')
  @Public()
  @ApiResponse({ status: 200, type: [CategoriesListResponse] })
  getCategories(@Query() params: GetCategoriesListDto) {
    return this.gamesService.getCategories(params);
  }

  // ▼▼▼ NUEVA RUTA: Debe ir ANTES de :gameId para evitar conflicto de UUID ▼▼▼
  @Get('featured')
  @Public()
  @SkipPlayerBlockedGuard()
  @ApiResponse({ status: 200 })
  getFeatured(
    @Headers('x-tenant-id') tenantId: string,
    @Req() request: Request,
    @Headers('authorization') bearerToken?: string,
  ) {
    let playerId: string | undefined;

    if (bearerToken) {
      const token = bearerToken.replace('Bearer ', '');
      const payload = jwt.decode(token) as { sub: string };
      playerId = payload?.sub;
    }

    // Llama al método del repositorio que ya tienes
    const deviceType = getRestrictionDeviceType(request, 'games.featured');
    return this.gamesService.getFeaturedGames(tenantId, deviceType, playerId);
  }
  // ▲▲▲ ----------------------------------------------------------------- ▲▲▲

  @Get(':gameId')
  @Public()
  @SkipPlayerBlockedGuard()
  @ApiResponse({ status: 200, type: GameListDto })
  @ApiResponse({ status: 404, description: 'Game not found' })
  getGameById(
    @Param('gameId', new ParseUUIDPipe()) gameId: string,
    @Req() request: Request,
    @Headers('x-tenant-id') tenantIdHeader?: string,
    @Headers('authorization') bearerToken?: string,
  ) {
    let playerId: string | undefined;

    if (bearerToken) {
      const token = bearerToken.replace('Bearer ', '');
      const payload = jwt.decode(token) as { sub: string };
      playerId = payload?.sub;
    }

    const tenantId = request.user?.tenantId || tenantIdHeader;
    const deviceType = getRestrictionDeviceType(request, 'games.findById');

    return this.gamesService.findById(gameId, tenantId, deviceType, playerId);
  }

  @UseGuards(JwtGuard)
  @Post('launch')
  @Header(
    'Cache-Control',
    'no-store, no-cache, must-revalidate, proxy-revalidate',
  )
  @Header('Pragma', 'no-cache')
  @Header('Expires', '0')
  @ApiResponse({ status: 200, type: LaunchGameResponseDto })
  @RequireKycLevelOneCheck()
  launchGame(@Body() body: LaunchGameDto, @Req() request: Request) {
    console.log('LaunchGame Request Body:', JSON.stringify(body));
    const IP = request.ip;
    const { clientType, restrictionDeviceType } = getClientDeviceContext(
      request,
      'games.launch',
    );
    const tenantId = request.user?.tenantId;

    const authHeader = request.headers.authorization;
    const token = authHeader?.replace('Bearer ', '');

    return this.gamesService.getRealLauncher(
      {
        clientType,
        playerIp: IP,
        gameId: body.gameId,
        playerId: body.playerId,
        locale: body.locale,
        restrictionDeviceType,
      },
      token,
      tenantId,
    );
  }

  @Get('players/:playerId/transactions')
  @UseGuards(JwtGuard)
  @ApiSecurity('access-token')
  getPlayerTransactions(
    @Param('playerId', new ParseUUIDPipe()) playerId: string,
    @Headers('x-tenant-id') tenantId: string,
    @Query() filters: GetPlayerTransactionsDto,
  ) {
    return this.gamesService.getPlayerTransactions(playerId, tenantId, filters);
  }

  @Get('players/:playerId/transactions/export/csv')
  @UseGuards(JwtGuard)
  @ApiSecurity('access-token')
  async exportPlayerTransactionsCsv(
    @Param('playerId', new ParseUUIDPipe()) playerId: string,
    @Headers('x-tenant-id') tenantId: string,
    @Query() filters: GetPlayerTransactionsDto,
    @Res() res: Response,
  ) {
    return this.sendPlayerTransactionsCsv(playerId, tenantId, filters, res);
  }

  @Get('players/:playerId/transactions/export-csv')
  @UseGuards(JwtGuard)
  @ApiSecurity('access-token')
  async exportPlayerTransactionsCsvLegacy(
    @Param('playerId', new ParseUUIDPipe()) playerId: string,
    @Headers('x-tenant-id') tenantId: string,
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

  @Get('players/:playerId/game-sessions')
  getPlayerGameSessions(
    @Param('playerId', new ParseUUIDPipe()) playerId: string,
    @Headers('x-tenant-id') tenantId: string,
    @Query() filters: GetPlayerGameSessionsDto,
  ) {
    return this.gamesService.getPlayerGameSessions(playerId, tenantId, filters);
  }

  @Get('players/:playerId/last-played')
  @UseGuards(JwtGuard)
  @SkipPlayerBlockedGuard()
  @ApiSecurity('access-token')
  @ApiResponse({
    status: 200,
    description: 'Returns the last games played by the player',
  })
  getLastPlayedGames(
    @Param('playerId', new ParseUUIDPipe()) playerId: string,
    @Headers('x-tenant-id') tenantId: string,
    @Query() filters: GetLastPlayedGamesDto,
    @Req() request: Request,
  ) {
    const deviceType = getRestrictionDeviceType(request, 'games.lastPlayed');
    return this.gamesService.getLastPlayedGames(
      playerId,
      tenantId,
      filters,
      deviceType,
    );
  }

  @Get('players/:playerId/game-sessions/export-csv')
  @Header('Content-Type', 'text/csv')
  async exportPlayerGameSessionsCsv(
    @Param('playerId', new ParseUUIDPipe()) playerId: string,
    @Headers('x-tenant-id') tenantId: string,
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

  @Get('players/:playerId/promo-transactions')
  @UseGuards(JwtGuard)
  @ApiSecurity('access-token')
  getPlayerPromoTransactions(
    @Param('playerId', new ParseUUIDPipe()) playerId: string,
    @Headers('x-tenant-id') tenantId: string,
    @Query() filters: GetPlayerPromoTransactionsDto,
  ) {
    return this.gamesService.getPlayerPromoTransactions(
      playerId,
      tenantId,
      filters,
    );
  }

  @Get('players/:playerId/promo-transactions/export-csv')
  @Header('Content-Type', 'text/csv')
  async exportPlayerPromoTransactionsCsv(
    @Param('playerId', new ParseUUIDPipe()) playerId: string,
    @Headers('x-tenant-id') tenantId: string,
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

  // --- Endpoints CRUD para Restricciones de Jugador (Internos) ---

  @Get('internal/players/:playerId/restrictions/games')
  @Public()
  getPlayerGameRestrictions(
    @Param('playerId', new ParseUUIDPipe()) playerId: string,
    @Query('tenantId', new ParseUUIDPipe()) tenantId: string,
  ) {
    return this.gamesService.getPlayerGameRestrictions(playerId, tenantId);
  }

  @Post('internal/players/restrictions/games')
  @Public()
  @HttpCode(HttpStatus.CREATED)
  addPlayerGameRestriction(
    @Body(new ValidationPipe()) dto: CreatePlayerGameRestrictionDto,
  ) {
    this.logger.log(
      `[addPlayerGameRestriction] Recibido DTO: ${JSON.stringify(dto)}`,
    );
    return this.gamesService.addPlayerGameRestriction(dto);
  }

  @Delete('internal/players/restrictions/games/:restrictionId')
  @Public()
  @HttpCode(HttpStatus.NO_CONTENT)
  removePlayerGameRestriction(
    @Param('restrictionId', new ParseUUIDPipe()) restrictionId: string,
  ) {
    return this.gamesService.removePlayerGameRestriction(restrictionId);
  }

  @Get('internal/players/:playerId/restrictions/producers')
  getPlayerProducerRestrictions(
    @Param('playerId', new ParseUUIDPipe()) playerId: string,
    @Query('tenantId', new ParseUUIDPipe()) tenantId: string,
  ) {
    return this.gamesService.getPlayerProducerRestrictions(playerId, tenantId);
  }

  @Post('internal/players/restrictions/producers')
  @HttpCode(HttpStatus.CREATED)
  addPlayerProducerRestriction(
    @Body(new ValidationPipe()) dto: CreatePlayerProducerRestrictionDto,
  ) {
    return this.gamesService.addPlayerProducerRestriction(dto);
  }

  @Delete('internal/players/restrictions/producers/:restrictionId')
  @HttpCode(HttpStatus.NO_CONTENT)
  removePlayerProducerRestriction(
    @Param('restrictionId', new ParseUUIDPipe()) restrictionId: string,
  ) {
    return this.gamesService.removePlayerProducerRestriction(restrictionId);
  }

  // --- Endpoints CRUD para Juegos favoritos de Jugador ---
  @Get('players/:playerId/favorite/games')
  @UseGuards(JwtGuard)
  @SkipPlayerBlockedGuard()
  @ApiSecurity('access-token')
  getPlayerFavoriteGames(
    @Param('playerId', new ParseUUIDPipe()) playerId: string,
    @Req() request: Request,
  ) {
    const tenantId = request.user?.tenantId;
    const deviceType = getRestrictionDeviceType(request, 'games.favoriteGames');
    return this.gamesService.getPlayerFavoriteGames(
      playerId,
      deviceType,
      tenantId,
    );
  }

  @Get('players/favorite/games/:favoriteGameId')
  @UseGuards(JwtGuard)
  @SkipPlayerBlockedGuard()
  @ApiSecurity('access-token')
  getPlayerFavoriteGame(
    @Param('favoriteGameId', new ParseUUIDPipe()) favoriteGameId: string,
    @Req() request: Request,
  ) {
    const tenantId = request.user?.tenantId;
    return this.gamesService.getPlayerFavoriteGame(favoriteGameId, tenantId);
  }

  @Post('players/favorite/games')
  @HttpCode(HttpStatus.CREATED)
  addPlayerFavoriteGame(
    @Body(new ValidationPipe()) dto: CreatePlayerFavoriteGameDto,
  ) {
    return this.gamesService.addPlayerFavoriteGame(dto);
  }

  @Delete('players/favorite/games/:favoriteGameId')
  @HttpCode(HttpStatus.NO_CONTENT)
  removePlayerFavoriteGame(
    @Param('favoriteGameId', new ParseUUIDPipe()) favoriteGameId: string,
  ) {
    return this.gamesService.removePlayerFavoriteGame(favoriteGameId);
  }

  // --- Endpoints CRUD para Juegos destacados de casino (Backoffice / Gestión) ---
  // NOTA: Mantuve estos endpoints "tenants/..." por si los usas para el panel de administración
  @Get('tenants/:tenantId/featured/games')
  @Public()
  @UseGuards(JwtGuard)
  @SkipPlayerBlockedGuard()
  @ApiSecurity('access-token')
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

  @Get('tenants/featured/games/:featuredGameId')
  @UseGuards(JwtGuard)
  @SkipPlayerBlockedGuard()
  @ApiSecurity('access-token')
  getFeaturedGame(
    @Param('featuredGameId', new ParseUUIDPipe()) featuredGameId: string,
    @Req() request: Request,
  ) {
    const tenantId = request.user?.tenantId || request.user?.tenant_id;
    return this.gamesService.getFeaturedGame(featuredGameId, tenantId);
  }

  @Post('tenants/featured/games')
  @UseGuards(JwtGuard)
  @ApiSecurity('bearer')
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

  @Patch('tenants/:tenantId/featured/games/order')
  @UseGuards(JwtGuard)
  @ApiSecurity('bearer')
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

  @Delete('tenants/featured/games/:featuredGameId')
  @UseGuards(JwtGuard)
  @ApiSecurity('bearer')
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

  @Get('tenants/:tenantId/featured-public')
  @SkipPlayerBlockedGuard()
  @ApiResponse({ status: 200 })
  getPublicFeaturedGames(
    @Param('tenantId', new ParseUUIDPipe()) tenantId: string,
    @Query('device') device?: string,
    @Headers('authorization') bearerToken?: string,
  ) {
    let playerId: string | undefined;

    if (bearerToken) {
      const token = bearerToken.replace('Bearer ', '');
      const payload = jwt.decode(token) as { sub: string };
      playerId = payload?.sub;
    }

    return this.gamesService.getPublicFeaturedGames(tenantId, device, playerId);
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
