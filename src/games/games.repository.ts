import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigType } from '@nestjs/config';
import { config } from 'src/config';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';

import { PrismaService } from '@db/prisma/prisma.service';
import { CreateSessionForUserParams } from './types/create-session-for-user';
import { paginate } from '@common/utils/pagination';
import { GameListDto } from './dtos/game.response';
import { PaginatedGamesDto } from './dtos/paginated-games.dto';
import { PaginateResult } from '@common/types/pagination.types';
import { Prisma, SessionTransactionType, TransactionStatus } from '@prisma/client';
import { GetCategoriesListDto } from './dtos/get-categories-list.dto';
import { CreatePlayerGameRestrictionDto } from './dtos/create-player-game-restriction.dto';
import { CreatePlayerProducerRestrictionDto } from './dtos/create-player-producer-restriction.dto';
import { GeolocationService } from 'src/geolocation/geolocation.service';
import { CreatePlayerFavoriteGameDto } from './dtos/create-player-favorite-game.dto';
import { CreateFeaturedGameDto } from './dtos/create-featured-game.dto copy';
import { GetPlayerTransactionsDto } from './dtos/get-player-transactions.dto';
import { GetPlayerPromoTransactionsDto } from './dtos/get-player-promo-transactions.dto';
import { GetPlayerGameSessionsDto } from './dtos/get-player-game-sessions.dto';

@Injectable()
export class GamesRepository {
    constructor(
        private prisma: PrismaService,
        @Inject(config.KEY) private env: ConfigType<typeof config>,
        private geolocation: GeolocationService,
        private httpService: HttpService,
    ) { }

    async findAll(
        params: PaginatedGamesDto,
        tenantId?: string,
    ): Promise<PaginateResult<GameListDto>> {
        const where: Prisma.GameWhereInput = { active: true };

        if (params.search)
            where.OR = [
                { title: { contains: params.search, mode: 'insensitive' } },
                { theme: { contains: params.search, mode: 'insensitive' } },
            ];

        if (params.producer) where.producerId = params.producer;
        if (params.category) where.category = params.category;
        if (typeof params.live === 'boolean') where.live = params.live;

        // Obtener restricciones del microservicio core si tenemos tenantId
        let restrictedGameIds: string[] = [];
        let restrictedProducerIds: string[] = [];

        if (tenantId) {
            try {
                const [gameRestrictions, producerRestrictions] = await Promise.all([
                    this.getGameRestrictionsFromCore(tenantId),
                    this.getProducerRestrictionsFromCore(tenantId),
                ]);

                restrictedGameIds = gameRestrictions;
                restrictedProducerIds = producerRestrictions;

                console.log('Restricted game IDs:', restrictedGameIds);
                console.log('Restricted producer IDs:', restrictedProducerIds);
            } catch (error) {
                console.error('Error fetching restrictions from core:', error.message);
                // Continuar sin restricciones si falla la llamada
            }
        }

        // Aplicar restricciones al where usando AND para combinar correctamente
        const notConditions: Prisma.GameWhereInput[] = [];

        if (restrictedGameIds.length > 0) {
            notConditions.push({ id: { notIn: restrictedGameIds } });
        }

        if (restrictedProducerIds.length > 0) {
            notConditions.push({ producerId: { notIn: restrictedProducerIds } });
        }

        // Solo agregar AND si hay restricciones
        if (notConditions.length > 0) {
            if (where.AND) {
                where.AND = Array.isArray(where.AND)
                    ? [...where.AND, ...notConditions]
                    : [where.AND, ...notConditions];
            } else {
                where.AND = notConditions;
            }
        }

        return paginate<GameListDto, Prisma.GameFindManyArgs>(this.prisma.game, {
            args: {
                omit: {
                    aggregatorId: true,
                    producerId: true,
                    devices: true,
                    releasedAt: true,
                    payout: true,
                    volatilityRating: true,
                    hitRate: true,
                    hasFreespins: true,
                    hasJackpot: true,
                    lines: true,
                    ways: true,
                    recalledAt: true,
                },
                include: { producer: true },
                where,
            },
            pagination: {
                limit: params.limit,
                cursor: params.cursor,
            },
        });
    }

    /**
     * Obtiene las restricciones de juegos del microservicio core
     * @param tenantId ID del tenant
     * @returns Array de IDs de juegos restringidos
     */
    private async getGameRestrictionsFromCore(
        tenantId: string,
    ): Promise<string[]> {
        try {
            const url = `${this.env.core.SERVICE_URL}/game-restrictions`;
            const response = await firstValueFrom(
                this.httpService.get<any>(url, {
                    headers: {
                        'x-tenant-id': tenantId,
                    },
                }),
            );

            // La respuesta de core tiene estructura paginada: { data: [], total, page, limit }
            const restrictions = Array.isArray(response.data.data)
                ? response.data.data
                : Array.isArray(response.data)
                    ? response.data
                    : [];

            // Filtrar solo los juegos que están activamente restringidos
            const restrictedIds = restrictions
                .filter((restriction) => restriction.is_active && restriction.game_id)
                .map((restriction) => restriction.game_id);

            return restrictedIds;
        } catch (error) {
            console.error(`Error calling core game-restrictions: ${error.message}`);
            return [];
        }
    }

    /**
     * Obtiene las restricciones de productores del microservicio core
     * @param tenantId ID del tenant
     * @returns Array de IDs de productores restringidos
     */
    private async getProducerRestrictionsFromCore(
        tenantId: string,
    ): Promise<string[]> {
        try {
            const url = `${this.env.core.SERVICE_URL}/producer-restrictions`;
            const response = await firstValueFrom(
                this.httpService.get<any>(url, {
                    headers: {
                        'x-tenant-id': tenantId,
                    },
                }),
            );

            // La respuesta de core tiene estructura paginada: { data: [], total, page, limit }
            const restrictions = Array.isArray(response.data.data)
                ? response.data.data
                : Array.isArray(response.data)
                    ? response.data
                    : [];

            // Filtrar solo los productores que están activamente restringidos
            const restrictedIds = restrictions
                .filter(
                    (restriction) => restriction.is_active && restriction.provider_id,
                )
                .map((restriction) => restriction.provider_id);

            console.log('Restricted producer IDs from core:', restrictedIds);
            return restrictedIds;
        } catch (error) {
            console.error(
                `Error calling core producer-restrictions: ${error.message}`,
            );
            return [];
        }
    }

    async findById(id: string) {
        const game = await this.prisma.game.findUnique({
            where: { id },
        });

        if (!game) throw new NotFoundException('Game not found');
    }

    async findByIdBBlocked(id: string): Promise<GameListDto> {
        const game = await this.prisma.game.findUnique({
            where: { id, active: true },
            omit: {
                aggregatorId: true,
                producerId: true,
                devices: true,
                releasedAt: true,
                payout: true,
                volatilityRating: true,
                hitRate: true,
                hasFreespins: true,
                hasJackpot: true,
                lines: true,
                ways: true,
                recalledAt: true,
            },
            include: { producer: true },
        });

        if (!game) throw new NotFoundException('Game not found');

        return game as GameListDto;
    }

    findByExternalId(externalId: string) {
        return this.prisma.game.findFirst({
            where: { externalId },
        });
    }

    async getCategories(params: GetCategoriesListDto) {
        const where: Prisma.GameWhereInput = {};

        if (typeof params.live === 'boolean') where.live = params.live;

        const categories = await this.prisma.game.groupBy({
            by: ['category'],
            where,
            _count: { category: true },
            orderBy: { _count: { category: 'desc' } },
        });

        return categories
            .map((c) => ({
                category: c.category,
                count: c._count.category,
            }))
            .filter((c) => {
                if (!params.search) return true;

                return c.category.toLowerCase().includes(params.search?.toLowerCase());
            });
    }

    async createSessionForPlayer(data: CreateSessionForUserParams) {
        await this.findById(data.gameId);

        const ipCountry = this.geolocation.getCountryFromIp(data.playerIp);

        return this.prisma.playerGameSession.create({
            data: {
                gameId: data.gameId,
                playerIp: data.playerIp,
                clientType: data.clientType,
                playerId: data.playerId,
                tenantId: '57761d22-05ac-4de8-951e-95f749fcc3b7',
                playerCountry: ipCountry,
            },
            include: {
                game: true,
            },
        });
    }

    async getPlayerTransactions(
        playerId: string,
        tenantId: string,
        filters: GetPlayerTransactionsDto,
    ) {
        const { page = 1, limit = 10 } = filters;
        const where = this.buildPlayerTransactionsWhere(
            playerId,
            tenantId,
            filters,
        );

        const skip = (page - 1) * limit;

        const [transactions, total] = await this.prisma.$transaction([
            this.prisma.gameSessionTransaction.findMany({
                where,
                include: this.getPlayerTransactionsInclude(),
                orderBy: {
                    createdAt: 'desc',
                },
                skip,
                take: limit,
            }),
            this.prisma.gameSessionTransaction.count({ where }),
        ]);

        return {
            data: this.mapPlayerTransactions(transactions),
            total,
            page,
            limit,
        };
    }

    async getPlayerPromoTransactions(
        playerId: string,
        tenantId: string,
        filters: GetPlayerPromoTransactionsDto,
    ) {
        const { page = 1, limit = 10 } = filters;
        const where = this.buildPlayerPromoTransactionsWhere(
            playerId,
            tenantId,
            filters,
        );

        const skip = (page - 1) * limit;

        const [transactions, total] = await this.prisma.$transaction([
            this.prisma.promoTransaction.findMany({
                where,
                include: this.getPlayerPromoTransactionsInclude(),
                orderBy: {
                    processedAt: 'desc',
                },
                skip,
                take: limit,
            }),
            this.prisma.promoTransaction.count({ where }),
        ]);

        return {
            data: this.mapPlayerPromoTransactions(transactions),
            total,
            page,
            limit,
        };
    }

    async getPlayerBonusMetrics(
        playerId: string,
        tenantId: string,
        currency: string,
        startDate: Date,
        endDate: Date,
    ) {
        const [sessionCount, aggregate] = await this.prisma.$transaction([
            this.prisma.playerGameSession.count({
                where: { playerId, tenantId },
            }),
            this.prisma.gameSessionTransaction.aggregate({
                where: {
                    session: {
                        playerId,
                        tenantId,
                    },
                    createdAt: {
                        gte: startDate,
                        lte: endDate,
                    },
                    currency,
                    status: TransactionStatus.OK,
                },
                _sum: {
                    betAmount: true,
                    winAmount: true,
                },
            }),
        ]);

        if (sessionCount === 0) {
            throw new NotFoundException('Player not found for tenant');
        }

        const totalWagered = aggregate._sum.betAmount
            ? Number(aggregate._sum.betAmount)
            : 0;
        const totalWin = aggregate._sum.winAmount
            ? Number(aggregate._sum.winAmount)
            : 0;
        const ggr = totalWagered - totalWin;

        return {
            totalWagered,
            ggr,
        };
    }

    async getPlayerGameSessions(
        playerId: string,
        tenantId: string,
        filters: GetPlayerGameSessionsDto,
    ) {
        const { page = 1, limit = 10 } = filters;
        const where = this.buildPlayerGameSessionsWhere(
            playerId,
            tenantId,
            filters,
        );

        const skip = (page - 1) * limit;

        const [sessions, total] = await this.prisma.$transaction([
            this.prisma.playerGameSession.findMany({
                where,
                include: this.getPlayerGameSessionsInclude(),
                orderBy: {
                    createdAt: 'desc',
                },
                skip,
                take: limit,
            }),
            this.prisma.playerGameSession.count({ where }),
        ]);

        return {
            data: this.mapPlayerGameSessions(sessions),
            total,
            page,
            limit,
        };
    }

    async getPlayerGameSessionsExport(
        playerId: string,
        tenantId: string,
        filters: GetPlayerGameSessionsDto,
    ) {
        const where = this.buildPlayerGameSessionsWhere(
            playerId,
            tenantId,
            filters,
        );

        const sessions = await this.prisma.playerGameSession.findMany({
            where,
            include: this.getPlayerGameSessionsInclude(),
            orderBy: {
                createdAt: 'desc',
            },
        });

        return this.mapPlayerGameSessions(sessions);
    }

    async getPlayerTransactionsExport(
        playerId: string,
        tenantId: string,
        filters: GetPlayerTransactionsDto,
    ) {
        const where = this.buildPlayerTransactionsWhere(
            playerId,
            tenantId,
            filters,
        );

        const transactions = await this.prisma.gameSessionTransaction.findMany({
            where,
            include: this.getPlayerTransactionsInclude(),
            orderBy: {
                createdAt: 'desc',
            },
        });

        return this.mapPlayerTransactions(transactions);
    }

    async getPlayerPromoTransactionsExport(
        playerId: string,
        tenantId: string,
        filters: GetPlayerPromoTransactionsDto,
    ) {
        const where = this.buildPlayerPromoTransactionsWhere(
            playerId,
            tenantId,
            filters,
        );

        const transactions = await this.prisma.promoTransaction.findMany({
            where,
            include: this.getPlayerPromoTransactionsInclude(),
            orderBy: {
                processedAt: 'desc',
            },
        });

        return this.mapPlayerPromoTransactions(transactions);
    }

    private buildPlayerTransactionsWhere(
        playerId: string,
        tenantId: string,
        filters: GetPlayerTransactionsDto,
    ): Prisma.GameSessionTransactionWhereInput {
        const { currency, dateFrom, dateTo, types, gameId } = filters;

        const sessionWhere: Prisma.PlayerGameSessionWhereInput = {
            playerId,
            tenantId,
        };

        if (gameId) {
            sessionWhere.gameId = gameId;
        }

        const where: Prisma.GameSessionTransactionWhereInput = {
            session: sessionWhere,
        };

        if (currency) {
            where.currency = currency;
        }

        if (types && types.length > 0) {
            where.type = { in: types };
        }

        if (dateFrom || dateTo) {
            where.createdAt = {
                ...(dateFrom ? { gte: dateFrom } : {}),
                ...(dateTo ? { lte: dateTo } : {}),
            };
        }

        return where;
    }

    private buildPlayerGameSessionsWhere(
        playerId: string,
        tenantId: string,
        filters: GetPlayerGameSessionsDto,
    ): Prisma.PlayerGameSessionWhereInput {
        const { gameId, clientType, dateFrom, dateTo } = filters;

        const where: Prisma.PlayerGameSessionWhereInput = {
            playerId,
            tenantId,
        };

        if (gameId) {
            where.gameId = gameId;
        }

        if (clientType) {
            where.clientType = clientType;
        }

        if (dateFrom || dateTo) {
            where.createdAt = {
                ...(dateFrom ? { gte: dateFrom } : {}),
                ...(dateTo ? { lte: dateTo } : {}),
            };
        }

        return where;
    }

    private getPlayerTransactionsInclude() {
        return {
            session: {
                select: {
                    id: true,
                    gameId: true,
                    playerId: true,
                    game: {
                        select: {
                            id: true,
                            title: true,
                            category: true,
                            producer: {
                                select: {
                                    name: true,
                                },
                            },
                        },
                    },
                },
            },
        };
    }

    private getPlayerGameSessionsInclude() {
        return {
            game: {
                select: {
                    id: true,
                    title: true,
                    category: true,
                    producer: {
                        select: {
                            name: true,
                        },
                    },
                },
            },
        };
    }

    private mapPlayerTransactions(transactions: any[]) {
        return transactions.map((transaction) => ({
            id: transaction.id,
            roundId: transaction.roundId,
            externalId: transaction.externalId,
            type: transaction.type,
            status: transaction.status,
            currency: transaction.currency,
            betAmount: transaction.betAmount,
            winAmount: transaction.winAmount,
            balanceBefore: transaction.balanceBefore,
            balanceAfter: transaction.balanceAfter,
            betAmountCash: transaction.betAmountCash,
            betAmountPromo: transaction.betAmountPromo,
            winAmountCash: transaction.winAmountCash,
            winAmountPromo: transaction.winAmountPromo,
            isJackpot: transaction.isJackpot,
            jackpotAmount: transaction.jackpotAmount,
            sessionId: transaction.sessionId,
            playerId: transaction.session?.playerId,
            game: transaction.session?.game
                ? {
                    id: transaction.session.game.id,
                    title: transaction.session.game.title,
                    category: transaction.session.game.category,
                    producerName: transaction.session.game.producer?.name,
                }
                : null,
            createdAt: transaction.createdAt,
            updatedAt: transaction.updatedAt,
        }));
    }

    private mapPlayerGameSessions(sessions: any[]) {
        return sessions.map((session) => ({
            id: session.id,
            playerId: session.playerId,
            tenantId: session.tenantId,
            gameId: session.gameId,
            playerIp: session.playerIp,
            playerCountry: session.playerCountry,
            clientType: session.clientType,
            createdAt: session.createdAt,
            game: session.game
                ? {
                    id: session.game.id,
                    title: session.game.title,
                    category: session.game.category,
                    producerName: session.game.producer?.name,
                }
                : null,
        }));
    }

    private buildPlayerPromoTransactionsWhere(
        playerId: string,
        tenantId: string,
        filters: GetPlayerPromoTransactionsDto,
    ): Prisma.PromoTransactionWhereInput {
        const { currency, dateFrom, dateTo, types, gameId } = filters;

        const where: Prisma.PromoTransactionWhereInput = {
            tenantId,
            playerId,
        };

        if (gameId) {
            where.gameId = gameId;
        }

        if (currency) {
            where.currency = currency;
        }

        if (types && types.length > 0) {
            where.type = { in: types };
        }

        if (dateFrom || dateTo) {
            where.processedAt = {
                ...(dateFrom ? { gte: dateFrom } : {}),
                ...(dateTo ? { lte: dateTo } : {}),
            };
        }

        return where;
    }

    private getPlayerPromoTransactionsInclude() {
        return {
            provider: {
                select: {
                    id: true,
                    name: true,
                    code: true,
                },
            },
            game: {
                select: {
                    id: true,
                    title: true,
                    category: true,
                    producer: {
                        select: {
                            name: true,
                        },
                    },
                },
            },
        };
    }

    private mapPlayerPromoTransactions(transactions: any[]) {
        return transactions.map((transaction) => ({
            id: transaction.id,
            externalId: transaction.externalId,
            rollbackId: transaction.rollbackId,
            type: transaction.type,
            status: transaction.status,
            currency: transaction.currency,
            amount: transaction.amount,
            prizeDetails: transaction.prizeDetails,
            eventId: transaction.eventId,
            eventType: transaction.eventType,
            balanceBefore: transaction.balanceBefore,
            balanceAfter: transaction.balanceAfter,
            processedAt: transaction.processedAt,
            updatedAt: transaction.updatedAt,
            details: transaction.details,
            provider: transaction.provider,
            game: transaction.game
                ? {
                    id: transaction.game.id,
                    title: transaction.game.title,
                    category: transaction.game.category,
                    producerName: transaction.game.producer?.name,
                }
                : null,
        }));
    }

    async searchInternal(term: string) {
        if (!term || term.length < 3) {
            return [];
        }

        return this.prisma.game.findMany({
            where: {
                title: { contains: term, mode: 'insensitive' },
                active: true,
            },
            select: {
                id: true,
                title: true,
            },
            take: 20,
        });
    }

    // --- MÉTODOS AÑADIDOS PARA RESTRICCIONES DE JUGADOR ---

    // Game Restrictions
    getPlayerGameRestrictions(playerId: string, tenantId: string) {
        return this.prisma.playerGameRestriction.findMany({
            where: { playerId, tenantId, isActive: true },
            include: {
                game: {
                    select: {
                        id: true,
                        title: true,
                        producer: {
                            select: {
                                name: true,
                            },
                        },
                    },
                },
            },
            orderBy: {
                createdAt: 'desc',
            },
        });
    }

    addPlayerGameRestriction(dto: CreatePlayerGameRestrictionDto) {
        return this.prisma.playerGameRestriction.create({
            data: dto,
        });
    }

    removePlayerGameRestriction(restrictionId: string) {
        return this.prisma.playerGameRestriction.delete({
            where: { id: restrictionId },
        });
    }

    /**
     * Verifica si un jugador tiene acceso a un juego específico
     * @param playerId ID del jugador
     * @param gameId ID del juego
     * @param tenantId ID del tenant
     * @returns true si tiene acceso, false si está restringido
     */
    async checkAccessInGames(
        playerId: string,
        gameId: string,
        tenantId: string,
    ): Promise<{ hasAccess: boolean; reason?: string }> {
        // Verificar si existe una restricción activa para este jugador y juego
        const restriction = await this.prisma.playerGameRestriction.findFirst({
            where: {
                playerId,
                gameId,
                tenantId,
                isActive: true,
            },
            select: {
                id: true,
                reason: true,
            },
        });

        if (restriction) {
            return {
                hasAccess: false,
                reason: restriction.reason || 'Game is restricted for this player',
            };
        }

        // Verificar si el productor del juego está restringido para este jugador
        const game = await this.prisma.game.findUnique({
            where: { id: gameId },
            select: { producerId: true },
        });

        if (game?.producerId) {
            const producerRestriction =
                await this.prisma.playerProducerRestriction.findFirst({
                    where: {
                        playerId,
                        producerId: game.producerId,
                        tenantId,
                        isActive: true,
                    },
                    select: {
                        id: true,
                        reason: true,
                    },
                });

            if (producerRestriction) {
                return {
                    hasAccess: false,
                    reason:
                        producerRestriction.reason ||
                        'Game producer is restricted for this player',
                };
            }
        }

        return { hasAccess: true };
    }

    // Producer Restrictions
    getPlayerProducerRestrictions(playerId: string, tenantId: string) {
        return this.prisma.playerProducerRestriction.findMany({
            where: { playerId, tenantId, isActive: true },
            include: {
                producer: {
                    select: { id: true, name: true },
                },
            },
            orderBy: {
                createdAt: 'desc',
            },
        });
    }

    addPlayerProducerRestriction(dto: CreatePlayerProducerRestrictionDto) {
        return this.prisma.playerProducerRestriction.create({
            data: dto,
        });
    }

    removePlayerProducerRestriction(restrictionId: string) {
        return this.prisma.playerProducerRestriction.delete({
            where: { id: restrictionId },
        });
    }

    // --- AÑADIDO: Método para buscar productores (CORREGIDO) ---
    getProducers() {
        return this.prisma.gameProducer.findMany({
            select: {
                id: true,
                name: true,
            },
            orderBy: {
                name: 'asc',
            },
        });
    }

    // --- Player Favorite Games ---
    async getPlayerFavoritegames(playerId: string, tenantId?: string) {
        const favoriteGames = await this.prisma.playerFavoriteGames.findMany({
            where: { playerId },
            include: {
                game: {
                    select: {
                        id: true,
                        title: true,
                        producerId: true,
                        producer: {
                            select: {
                                name: true,
                            },
                        },
                    },
                },
            },
            orderBy: {
                createdAt: 'desc',
            },
        });

        // Si no hay tenantId, retornar todos
        if (!tenantId) {
            return favoriteGames;
        }

        // Obtener restricciones y filtrar
        try {
            const [gameRestrictions, producerRestrictions] = await Promise.all([
                this.getGameRestrictionsFromCore(tenantId),
                this.getProducerRestrictionsFromCore(tenantId),
            ]);

            return favoriteGames.filter((fg) => {
                if (!fg.game) return false;

                // Verificar si el juego está restringido
                if (gameRestrictions.includes(fg.game.id)) return false;

                // Verificar si el productor está restringido
                if (
                    fg.game.producerId &&
                    producerRestrictions.includes(fg.game.producerId)
                ) {
                    return false;
                }

                return true;
            });
        } catch (error) {
            console.error(
                'Error fetching restrictions for favorite games:',
                error.message,
            );
            return favoriteGames;
        }
    }

    async getPlayerFavoritegame(favoriteGameId: string, tenantId?: string) {
        const favoriteGame = await this.prisma.playerFavoriteGames.findUnique({
            where: { id: favoriteGameId },
            include: {
                game: {
                    select: {
                        id: true,
                        title: true,
                        producerId: true,
                        producer: {
                            select: {
                                name: true,
                            },
                        },
                    },
                },
            },
        });

        if (!favoriteGame || !favoriteGame.game) return null;

        // Si no hay tenantId, retornar el juego
        if (!tenantId) {
            return favoriteGame;
        }

        // Verificar restricciones
        try {
            const [gameRestrictions, producerRestrictions] = await Promise.all([
                this.getGameRestrictionsFromCore(tenantId),
                this.getProducerRestrictionsFromCore(tenantId),
            ]);

            // Verificar si el juego está restringido
            if (gameRestrictions.includes(favoriteGame.game.id)) {
                return null;
            }

            // Verificar si el productor está restringido
            if (
                favoriteGame.game.producerId &&
                producerRestrictions.includes(favoriteGame.game.producerId)
            ) {
                return null;
            }

            return favoriteGame;
        } catch (error) {
            console.error(
                'Error checking restrictions for favorite game:',
                error.message,
            );
            return favoriteGame;
        }
    }

    addPlayerFavoriteGame(dto: CreatePlayerFavoriteGameDto) {
        return this.prisma.playerFavoriteGames.create({
            data: dto,
        });
    }

    removePlayerFavoriteGame(favoriteGameId: string) {
        return this.prisma.playerFavoriteGames.delete({
            where: { id: favoriteGameId },
        });
    }

    async getFeaturedGames(tenantId: string) {
        // 1. Obtener restricciones (igual que antes)
        let restrictedGameIds: string[] = [];
        let restrictedProducerIds: string[] = [];

        try {
            const [gameRestrictions, producerRestrictions] = await Promise.all([
                this.getGameRestrictionsFromCore(tenantId),
                this.getProducerRestrictionsFromCore(tenantId),
            ]);

            restrictedGameIds = gameRestrictions;
            restrictedProducerIds = producerRestrictions;
        } catch (error) {
            console.error(
                'Error fetching restrictions for featured games:',
                error.message,
            );
        }

        // 2. Buscar en BD incluyendo los campos nuevos (thumbnails, devices, category)
        const featuredGames = await this.prisma.featuredGame.findMany({
            where: { tenantId },
            include: {
                game: {
                    select: {
                        id: true,
                        title: true,
                        producerId: true,
                        // ▼▼▼ CAMPOS AGREGADOS PARA EL ENDPOINT PÚBLICO ▼▼▼
                        thumbnails: true,
                        category: true,
                        devices: true,
                        // ▲▲▲ ----------------------------------------- ▲▲▲
                        producer: {
                            select: {
                                name: true,
                            },
                        },
                    },
                },
            },
            orderBy: {
                createdAt: 'desc',
            },
        });

        // 3. Filtrar restringidos (igual que antes)
        return featuredGames.filter((fg) => {
            if (!fg.game) return false;

            if (restrictedGameIds.includes(fg.game.id)) return false;

            if (
                fg.game.producerId &&
                restrictedProducerIds.includes(fg.game.producerId)
            )
                return false;

            return true;
        });
    }

    async getFeaturedGame(id: string, tenantId: string) {
        return this.prisma.featuredGame.findFirst({
            where: {
                id,
                tenantId,
            },
            include: {
                game: {
                    select: {
                        id: true,
                        title: true,
                        producerId: true,
                        thumbnails: true,
                        category: true,
                        devices: true,
                        producer: {
                            select: {
                                name: true,
                            },
                        },
                    },
                },
            },
        });
    }

    addFeatureGame(dto: CreateFeaturedGameDto) {
        return this.prisma.featuredGame.create({
            data: dto,
        });
    }

    removeFeatureGame(featuredGameId: string) {
        return this.prisma.featuredGame.delete({
            where: { id: featuredGameId },
        });
    }
}
