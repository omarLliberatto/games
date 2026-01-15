import {
    Body,
    Controller,
    Get,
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
import { ApiResponse, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { Request, Response } from 'express';

import { GamesService } from './games.service';
import { getClientDeviceType } from '@common/utils/client-device-type';

import { GameListDto } from './dtos/game.response';
import { LaunchGameDto, LaunchGameResponseDto } from './dtos/launch-game.dto';
import { PaginatedGamesDto } from './dtos/paginated-games.dto';
import { createPaginatedResponseDto } from '@common/types/pagination.types';
import { GetCategoriesListDto } from './dtos/get-categories-list.dto';
import { CategoriesListResponse } from './dtos/categories-list.response';

import { JwtGuard } from 'src/auth/guards/jwt-auth.guard';
import { ApiKeyGuard } from 'src/auth/guards/api-key.guard';
import { CreatePlayerGameRestrictionDto } from './dtos/create-player-game-restriction.dto';
import { CreatePlayerProducerRestrictionDto } from './dtos/create-player-producer-restriction.dto';
import { CreatePlayerFavoriteGameDto } from './dtos/create-player-favorite-game.dto';
import { CreateFeaturedGameDto } from './dtos/create-featured-game.dto copy';
import { GetPlayerTransactionsDto } from './dtos/get-player-transactions.dto';
import { GetPlayerPromoTransactionsDto } from './dtos/get-player-promo-transactions.dto';
import { GetPlayerGameSessionsDto } from './dtos/get-player-game-sessions.dto';

const PaginatedGamesResponse = createPaginatedResponseDto(GameListDto);

@Controller('games')
@ApiTags('Games')
export class GamesController {
    private readonly logger = new Logger(GamesController.name);
    constructor(private gamesService: GamesService) { }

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
    @ApiResponse({ status: 200, type: PaginatedGamesResponse })
    findAll(@Query() params: PaginatedGamesDto, @Req() request: Request) {
        const tenantId = request.user?.tenantId;
        console.log('Tenant ID extracted:', tenantId);
        return this.gamesService.findAll(params, tenantId);
    }

    @Get('categories')
    @ApiResponse({ status: 200, type: [CategoriesListResponse] })
    getCategories(@Query() params: GetCategoriesListDto) {
        return this.gamesService.getCategories(params);
    }

    // ▼▼▼ NUEVA RUTA: Debe ir ANTES de :gameId para evitar conflicto de UUID ▼▼▼
    @Get('featured')
    @ApiResponse({ status: 200 })
    getFeatured(@Headers('x-tenant-id') tenantId: string) {
        // Llama al método del repositorio que ya tienes
        return this.gamesService.getFeaturedGames(tenantId);
    }
    // ▲▲▲ ----------------------------------------------------------------- ▲▲▲

    @Get(':gameId')
    @ApiResponse({ status: 200, type: GameListDto })
    @ApiResponse({ status: 404, description: 'Game not found' })
    getGameById(@Param('gameId', new ParseUUIDPipe()) gameId: string) {
        return this.gamesService.findById(gameId);
    }

    @UseGuards(JwtGuard)
    @Post('launch')
    @ApiResponse({ status: 200, type: LaunchGameResponseDto })
    launchGame(@Body() body: LaunchGameDto, @Req() request: Request) {
        const IP = request.ip;
        const clientType = getClientDeviceType(request);
        const tenantId = request.user?.tenantId;

        const authHeader = request.headers.authorization;
        const token = authHeader?.replace('Bearer ', '');

        return this.gamesService.getRealLauncher(
            {
                clientType,
                playerIp: IP,
                gameId: body.gameId,
                playerId: body.playerId,
            },
            token,
            tenantId,
        );
    }

    @Get('players/:playerId/transactions')
    @UseGuards(JwtGuard)
    @ApiSecurity('bearer')
    getPlayerTransactions(
        @Param('playerId', new ParseUUIDPipe()) playerId: string,
        @Headers('x-tenant-id') tenantId: string,
        @Query() filters: GetPlayerTransactionsDto,
    ) {
        return this.gamesService.getPlayerTransactions(playerId, tenantId, filters);
    }

    @Get('players/:playerId/transactions/export-csv')
    @Header('Content-Type', 'text/csv')
    async exportPlayerTransactionsCsv(
        @Param('playerId', new ParseUUIDPipe()) playerId: string,
        @Headers('x-tenant-id') tenantId: string,
        @Query() filters: GetPlayerTransactionsDto,
        @Req() request: Request,
        @Res() res: Response,
    ) {
        const hasLimit = Object.prototype.hasOwnProperty.call(
            request.query,
            'limit',
        );
        const hasPage = Object.prototype.hasOwnProperty.call(request.query, 'page');
        const exportFilters: GetPlayerTransactionsDto = {
            ...filters,
            page: hasPage ? filters.page : 1,
            limit: hasLimit ? filters.limit : 1000,
        };
        const transactions = await this.gamesService.getPlayerTransactionsExport(
            playerId,
            tenantId,
            exportFilters,
        );
        const csv = this.generatePlayerTransactionsCsv(transactions);
        const filename = this.buildExportFilename(
            `player-${playerId}-transactions`,
            exportFilters.dateFrom,
            exportFilters.dateTo,
        );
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
    @ApiSecurity('bearer')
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
    getPlayerGameRestrictions(
        @Param('playerId', new ParseUUIDPipe()) playerId: string,
        @Query('tenantId', new ParseUUIDPipe()) tenantId: string,
    ) {
        return this.gamesService.getPlayerGameRestrictions(playerId, tenantId);
    }

    @Post('internal/players/restrictions/games')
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
    @ApiSecurity('bearer')
    getPlayerFavoriteGames(
        @Param('playerId', new ParseUUIDPipe()) playerId: string,
        @Req() request: Request,
    ) {
        const tenantId = request.user?.tenantId;
        return this.gamesService.getPlayerFavoriteGames(playerId, tenantId);
    }

    @Get('players/favorite/games/:favoriteGameId')
    @UseGuards(JwtGuard)
    @ApiSecurity('bearer')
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
    @UseGuards(JwtGuard)
    @ApiSecurity('bearer')
    getFeaturedGamesManagement(@Param('tenantId', new ParseUUIDPipe()) tenantId: string) {
        return this.gamesService.getFeaturedGames(tenantId);
    }

    @Get('tenants/featured/games/:featuredGameId')
    @UseGuards(JwtGuard)
    @ApiSecurity('bearer')
    getFeaturedGame(
        @Param('featuredGameId', new ParseUUIDPipe()) featuredGameId: string,
        @Req() request: Request,
    ) {
        const tenantId = request.user?.tenantId || request.user?.tenant_id;
        return this.gamesService.getFeaturedGame(featuredGameId, tenantId);
    }

    @Post('tenants/featured/games')
    @HttpCode(HttpStatus.CREATED)
    addFeatureGame(@Body(new ValidationPipe()) dto: CreateFeaturedGameDto) {
        return this.gamesService.addFeaturedGame(dto);
    }

    @Delete('tenants/featured/games/:featuredGameId')
    @HttpCode(HttpStatus.NO_CONTENT)
    removeFeaturedGame(
        @Param('featuredGameId', new ParseUUIDPipe()) featuredGameId: string,
    ) {
        return this.gamesService.removeFeaturedGame(featuredGameId);
    }

    @Get('tenants/:tenantId/featured-public')
    @ApiResponse({ status: 200 })
    getPublicFeaturedGames(
        @Param('tenantId', new ParseUUIDPipe()) tenantId: string,
        @Query('device') device?: string,
    ) {
        return this.gamesService.getPublicFeaturedGames(tenantId, device);
    }

    private generatePlayerTransactionsCsv(transactions: any[]): string {
        const headers = [
            'Fecha',
            'Juego',
            'Categoria',
            'Productor',
            'Tipo',
            'Estado',
            'Moneda',
            'Apuesta',
            'Ganancia',
            'Balance Antes',
            'Balance Despues',
            'Apuesta Cash',
            'Apuesta Promo',
            'Ganancia Cash',
            'Ganancia Promo',
            'Jackpot',
            'Monto Jackpot',
            'Round ID',
            'External ID',
            'Session ID',
            'Player ID',
        ];

        const rows = transactions.map((transaction) => [
            transaction.createdAt,
            transaction.game?.title,
            transaction.game?.category,
            transaction.game?.producerName,
            transaction.type,
            transaction.status,
            transaction.currency,
            transaction.betAmount,
            transaction.winAmount,
            transaction.balanceBefore,
            transaction.balanceAfter,
            transaction.betAmountCash,
            transaction.betAmountPromo,
            transaction.winAmountCash,
            transaction.winAmountPromo,
            transaction.isJackpot,
            transaction.jackpotAmount,
            transaction.roundId,
            transaction.externalId,
            transaction.sessionId,
            transaction.playerId,
        ]);

        return this.buildCsv(headers, rows);
    }

    private generatePlayerPromoTransactionsCsv(transactions: any[]): string {
        const headers = [
            'Fecha',
            'Tipo',
            'Estado',
            'Moneda',
            'Monto',
            'Prize Details',
            'Event ID',
            'Event Type',
            'Balance Antes',
            'Balance Despues',
            'Proveedor',
            'Proveedor Codigo',
            'Juego',
            'Categoria',
            'Productor',
            'External ID',
            'Rollback ID',
            'Detalles',
        ];

        const rows = transactions.map((transaction) => [
            transaction.processedAt,
            transaction.type,
            transaction.status,
            transaction.currency,
            transaction.amount,
            transaction.prizeDetails,
            transaction.eventId,
            transaction.eventType,
            transaction.balanceBefore,
            transaction.balanceAfter,
            transaction.provider?.name,
            transaction.provider?.code,
            transaction.game?.title,
            transaction.game?.category,
            transaction.game?.producerName,
            transaction.externalId,
            transaction.rollbackId,
            transaction.details,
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
        ]);

        return this.buildCsv(headers, rows);
    }

    private buildCsv(headers: string[], rows: Array<Array<unknown>>): string {
        const csvRows = rows.map((row) =>
            row
                .map((value) =>
                    this.escapeCsv(this.formatCsvValue(value)),
                )
                .join(','),
        );
        return [headers.join(','), ...csvRows].join('\n');
    }

    private formatCsvValue(value: unknown): string {
        if (value === null || value === undefined) return '';
        if (value instanceof Date) return value.toISOString();
        if (typeof value === 'object') return JSON.stringify(value);
        return String(value);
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

    private formatFilenameDate(value?: Date): string {
        if (!value) return 'all';
        const date = new Date(value);
        if (Number.isNaN(date.getTime())) return 'all';
        return date.toISOString().slice(0, 10);
    }
}
