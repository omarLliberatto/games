import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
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
import { Prisma, TransactionStatus } from '@prisma/client';
import { GetCategoriesListDto } from './dtos/get-categories-list.dto';
import { CreatePlayerGameRestrictionDto } from './dtos/create-player-game-restriction.dto';
import { CreatePlayerProducerRestrictionDto } from './dtos/create-player-producer-restriction.dto';
import { GeolocationService } from 'src/geolocation/geolocation.service';
import { CreatePlayerFavoriteGameDto } from './dtos/create-player-favorite-game.dto';
import { CreateFeaturedGameDto } from './dtos/create-featured-game.dto copy';
import { GetPlayerTransactionsDto } from './dtos/get-player-transactions.dto';
import { GetPlayerPromoTransactionsDto } from './dtos/get-player-promo-transactions.dto';
import { GetPlayerGameSessionsDto } from './dtos/get-player-game-sessions.dto';
import { GetLastPlayedGamesDto } from './dtos/get-last-played-games.dto';

import { PlayersService } from '@common/services/players.service';
import { type RestrictionDeviceType } from '@common/types/device-type';
import { WalletsInternalService } from '@common/services/wallets-internal.service';

@Injectable()
export class GamesRepository {
  private logger = new Logger(GamesRepository.name);

  constructor(
    private prisma: PrismaService,
    @Inject(config.KEY) private env: ConfigType<typeof config>,
    private geolocation: GeolocationService,
    private httpService: HttpService,
    private playerResolver: PlayersService,
    private walletsService: WalletsInternalService,
  ) {}

  private async getTenantProducerRestrictions(tenantId: string) {
    return this.prisma.producerExclusion.findMany({
      select: { producerId: true },
      where: { tenantId },
    });
  }

  /**
   * Verifica si un productor está excluido para un tenant específico
   * @param producerId ID del productor
   * @param tenantId ID del tenant
   * @returns true si el productor está excluido, false en caso contrario
   */
  async isProducerExcludedForTenant(
    producerId: string,
    tenantId: string,
  ): Promise<boolean> {
    const exclusion = await this.prisma.producerExclusion.findUnique({
      where: {
        producerId_tenantId: { producerId, tenantId },
      },
    });
    return !!exclusion;
  }

  /**
   * Verifica si un juego está excluido para un tenant (por productor o juego directamente)
   * @param gameId ID del juego (interno)
   * @param tenantId ID del tenant
   * @returns Objeto con isExcluded y reason
   */
  async isGameExcludedForTenant(
    gameId: string,
    tenantId: string,
  ): Promise<{ isExcluded: boolean; reason?: string }> {
    // Verificar si el juego está directamente excluido
    const gameExclusion = await this.prisma.gameExclusion.findUnique({
      where: {
        gameId_tenantId: { gameId, tenantId },
      },
    });

    if (gameExclusion) {
      return {
        isExcluded: true,
        reason: gameExclusion.reason || 'Game is excluded for this tenant',
      };
    }

    // Verificar si el productor del juego está excluido
    const game = await this.prisma.game.findUnique({
      where: { id: gameId },
      select: { producerId: true },
    });

    if (game?.producerId) {
      const producerExcluded = await this.isProducerExcludedForTenant(
        game.producerId,
        tenantId,
      );
      if (producerExcluded) {
        return {
          isExcluded: true,
          reason: 'Game producer is excluded for this tenant',
        };
      }
    }

    return { isExcluded: false };
  }

  /**
   * Verifica si un juego (por externalId) está excluido para un tenant
   * @param externalId ID externo del juego
   * @param tenantId ID del tenant
   * @returns Objeto con isExcluded y reason
   */
  async isGameExcludedByExternalId(
    externalId: string,
    tenantId: string,
  ): Promise<{ isExcluded: boolean; reason?: string }> {
    const game = await this.prisma.game.findFirst({
      where: { externalId },
      select: { id: true, producerId: true },
    });

    if (!game) {
      return { isExcluded: false };
    }

    return this.isGameExcludedForTenant(game.id, tenantId);
  }

  /**
   * Verifica si un productor (por nombre) está excluido para un tenant
   * @param producerName Nombre del productor
   * @param tenantId ID del tenant
   * @returns Objeto con isExcluded y reason
   */
  async isProducerExcludedByName(
    producerName: string,
    tenantId: string,
  ): Promise<{ isExcluded: boolean; reason?: string }> {
    const producer = await this.prisma.gameProducer.findFirst({
      where: {
        name: { equals: producerName, mode: 'insensitive' },
      },
      select: { id: true },
    });

    if (!producer) {
      return { isExcluded: false };
    }

    const excluded = await this.isProducerExcludedForTenant(
      producer.id,
      tenantId,
    );
    if (excluded) {
      return {
        isExcluded: true,
        reason: 'Game producer is excluded for this tenant',
      };
    }

    return { isExcluded: false };
  }

  private async getMergedRestrictions(
    tenantId: string,
    deviceType?: RestrictionDeviceType,
    playerId?: string,
  ): Promise<{ restrictedGameIds: string[]; restrictedProducerIds: string[] }> {
    // Always get local producer exclusions (these don't depend on external services)
    const producerRestrictions =
      await this.getTenantProducerRestrictions(tenantId);
    const restrictedProducerIds = [
      ...producerRestrictions.map((restriction) => restriction.producerId),
    ];

    let restrictedGameIds: string[] = [];

    // Try to get restrictions from core service, but don't fail if it's unavailable
    try {
      const [
        gameRestrictions,
        coreProducerRestrictions,
        playerGameRestrictions,
        playerProducerRestrictions,
      ] = await Promise.all([
        this.getGameRestrictionsFromCore(tenantId, deviceType),
        this.getProducerRestrictionsFromCore(tenantId),
        playerId
          ? this.playerResolver.getRestrictedGames(playerId, tenantId)
          : Promise.resolve({ data: [] }),
        playerId
          ? this.playerResolver.getRestrictedProducers(playerId, tenantId)
          : Promise.resolve({ data: [] }),
      ]);

      restrictedGameIds = [
        ...gameRestrictions,
        ...playerGameRestrictions.data
          .filter((r) => r.isActive)
          .map((r) => r.gameId),
      ];

      restrictedProducerIds.push(...coreProducerRestrictions);

      // Add player-level producer restrictions
      const playerProducerIds = playerProducerRestrictions.data
        .filter((r) => r.isActive)
        .map((r) => r.producerId);
      restrictedProducerIds.push(...playerProducerIds);
    } catch (error) {
      this.logger.error(`Error fetching merged restrictions: ${error.message}`);
      // Continue with local restrictions only (producer exclusions are already included)
    }

    return {
      restrictedGameIds: [...new Set(restrictedGameIds)],
      restrictedProducerIds: [...new Set(restrictedProducerIds)],
    };
  }

  private restrictionMatchesDevice(
    restrictionDevice: unknown,
    requestedDevice?: RestrictionDeviceType,
  ): boolean {
    if (!requestedDevice) {
      return true;
    }

    return !restrictionDevice || restrictionDevice === requestedDevice;
  }

  async findAll(
    params: PaginatedGamesDto,
    excludeFeaturedFromList: boolean,
    deviceType: RestrictionDeviceType,
    tenantId?: string,
    playerId?: string,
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

    // Obtener restricciones
    let restrictedGameIds: string[] = [];
    let restrictedProducerIds: string[] = [];

    if (tenantId) {
      const restrictions = await this.getMergedRestrictions(
        tenantId,
        deviceType,
        playerId,
      );
      restrictedGameIds = restrictions.restrictedGameIds;
      restrictedProducerIds = restrictions.restrictedProducerIds;

      if (excludeFeaturedFromList) {
        const featuredGames = await this.prisma.featuredGame.findMany({
          where: { tenantId },
          select: { gameId: true },
        });
        if (featuredGames.length > 0) {
          const featuredGameIds = featuredGames.map((fg) => fg.gameId);
          restrictedGameIds = [...restrictedGameIds, ...featuredGameIds];
        }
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
    restrictedDevice?: RestrictionDeviceType,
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
        .filter(
          (restriction: any) =>
            restriction.is_active &&
            restriction.game_id &&
            this.restrictionMatchesDevice(
              restriction.device_type,
              restrictedDevice,
            ),
        )
        .map((restriction: any) => restriction.game_id);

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
        restrictionDeviceType: data.restrictionDeviceType,
        playerId: data.playerId,
        tenantId: data.tenantId,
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

    this.logger.log(
      `[getPlayerTransactions] query ${JSON.stringify({
        playerId,
        tenantId,
        filters,
        where,
        page,
        limit,
        skip,
      })}`,
    );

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

    const walletTypesById = await this.getWalletTypesByIds(
      transactions.map((transaction) => transaction.walletId),
    );

    this.logger.log(
      `[getPlayerTransactions] result ${JSON.stringify({
        playerId,
        tenantId,
        total,
        page,
        limit,
        returned: transactions.length,
        sampleTransactions: transactions.slice(0, 3).map((transaction) => ({
          id: transaction.id,
          sessionId: transaction.sessionId,
          type: transaction.type,
          status: transaction.status,
          currency: transaction.currency,
          sessionPlayerId: transaction.session?.playerId,
          sessionGameId: transaction.session?.gameId,
          createdAt: transaction.createdAt,
        })),
      })}`,
    );

    return {
      data: this.mapPlayerTransactions(transactions, walletTypesById),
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

    const mappedSessions = this.mapPlayerGameSessions(sessions);
    const walletTypeBySession = await this.getWalletTypeBySession(
      mappedSessions.map((session) => session.id),
    );

    return {
      data: this.attachWalletTypeToSessions(
        mappedSessions,
        walletTypeBySession,
      ),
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

    const mappedSessions = this.mapPlayerGameSessions(sessions);
    const walletTypeBySession = await this.getWalletTypeBySession(
      mappedSessions.map((session) => session.id),
    );

    return this.attachWalletTypeToSessions(mappedSessions, walletTypeBySession);
  }

  async getLastPlayedGames(
    playerId: string,
    tenantId: string,
    filters: GetLastPlayedGamesDto,
    deviceType: RestrictionDeviceType,
  ) {
    const { limit = 20 } = filters;

    // Obtener restricciones
    const { restrictedGameIds, restrictedProducerIds } =
      await this.getMergedRestrictions(tenantId, deviceType, playerId);

    // Obtener las últimas sesiones del jugador con información del juego
    const sessions = await this.prisma.playerGameSession.findMany({
      where: {
        playerId,
        tenantId,
      },
      include: {
        game: {
          select: {
            id: true,
            title: true,
            codeName: true,
            externalId: true,
            category: true,
            producerId: true,
            producer: {
              select: {
                name: true,
              },
            },
            thumbnails: true,
            live: true,
            active: true,
            devices: true,
          },
        },
      },
      orderBy: {
        createdAt: 'desc',
      },
      take: 100, // Tomamos más para poder filtrar y quedarnos con los únicos
    });

    // Filtrar juegos restringidos y mapear a estructura única por juego
    const seenGames = new Set<string>();
    const uniqueGames = [];

    for (const session of sessions) {
      if (!session.game || !session.game.active) continue;

      // Verificar si el juego está restringido
      if (restrictedGameIds.includes(session.game.id)) continue;

      // Verificar si el productor está restringido
      if (
        session.game.producerId &&
        restrictedProducerIds.includes(session.game.producerId)
      ) {
        continue;
      }

      // Solo agregar juegos únicos (el primero de cada juego es el más reciente)
      if (!seenGames.has(session.game.id)) {
        seenGames.add(session.game.id);
        uniqueGames.push({
          id: session.game.id,
          title: session.game.title,
          codeName: session.game.codeName,
          externalId: session.game.externalId,
          category: session.game.category,
          producer: session.game.producer?.name,
          producerId: session.game.producerId,
          thumbnails: session.game.thumbnails,
          live: session.game.live,
          devices: session.game.devices,
          lastPlayedAt: session.createdAt,
        });

        // Si alcanzamos el límite, detenemos
        if (uniqueGames.length >= limit) {
          break;
        }
      }
    }

    return uniqueGames;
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

    const walletTypesById = await this.getWalletTypesByIds(
      transactions.map((transaction) => transaction.walletId),
    );

    return this.mapPlayerTransactions(transactions, walletTypesById);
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

  private mapPlayerTransactions(
    transactions: any[],
    walletTypesById?: Map<string, string>,
  ) {
    return transactions.map((transaction) => ({
      id: transaction.id,
      roundId: transaction.roundId,
      externalId: transaction.externalId,
      type: transaction.type,
      status: transaction.status,
      walletId: transaction.walletId,
      walletType: walletTypesById?.get(transaction.walletId) ?? null,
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
      walletType: null,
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

  private async getWalletIdsBySession(sessionIds: string[]) {
    if (sessionIds.length === 0) return new Map<string, string[]>();

    const rows = await this.prisma.gameSessionTransaction.findMany({
      where: { sessionId: { in: sessionIds } },
      select: { sessionId: true, walletId: true },
    });

    const walletIdsBySession = new Map<string, Set<string>>();
    for (const row of rows) {
      if (!row.walletId) continue;
      const existing = walletIdsBySession.get(row.sessionId);
      if (existing) {
        existing.add(row.walletId);
      } else {
        walletIdsBySession.set(row.sessionId, new Set([row.walletId]));
      }
    }

    const normalized = new Map<string, string[]>();
    for (const [sessionId, walletIds] of walletIdsBySession.entries()) {
      normalized.set(sessionId, Array.from(walletIds).sort());
    }

    return normalized;
  }

  private async getWalletTypeBySession(sessionIds: string[]) {
    const walletIdsBySession = await this.getWalletIdsBySession(sessionIds);
    const walletIds = Array.from(walletIdsBySession.values()).flat();
    const walletTypesById = await this.getWalletTypesByIds(walletIds);

    const walletTypeBySession = new Map<string, string>();
    for (const [
      sessionId,
      walletIdsForSession,
    ] of walletIdsBySession.entries()) {
      let selectedType: string | undefined;
      for (const walletId of walletIdsForSession) {
        const type = walletTypesById.get(walletId);
        if (type) {
          selectedType = type;
          break;
        }
      }
      if (selectedType) {
        walletTypeBySession.set(sessionId, selectedType);
      }
    }

    return walletTypeBySession;
  }

  private attachWalletTypeToSessions(
    sessions: Array<{ id: string } & Record<string, unknown>>,
    walletTypeBySession: Map<string, string>,
  ) {
    return sessions.map((session) => ({
      ...session,
      walletType: walletTypeBySession.get(session.id) ?? null,
    }));
  }

  private async getWalletTypesByIds(walletIds: string[]) {
    const normalizedIds = Array.from(
      new Set(walletIds.filter((walletId) => this.isValidWalletId(walletId))),
    );

    if (normalizedIds.length === 0) return new Map<string, string>();

    const results = await Promise.all(
      normalizedIds.map(async (walletId) => {
        try {
          const wallet = await this.walletsService.getWalletById(walletId);
          return [walletId, wallet.type] as const;
        } catch (error) {
          const message =
            error instanceof Error ? error.message : 'Unknown error';
          this.logger.warn(
            `Failed to resolve wallet type for wallet ${walletId}: ${message}`,
          );
          return [walletId, 'UNKNOWN'] as const;
        }
      }),
    );

    return new Map<string, string>(results);
  }

  private isValidWalletId(walletId?: string) {
    if (!walletId) return false;
    if (walletId === '-' || walletId === 'NOT-APPLICABLE') return false;
    return true;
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
      gain:
        transaction.balanceAfter != null && transaction.balanceBefore != null
          ? new Prisma.Decimal(transaction.balanceAfter).minus(
              transaction.balanceBefore,
            )
          : null,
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
    // 1. Verificar exclusiones a nivel de tenant (primero para bloquear antes que restricciones individuales)
    const tenantExclusion = await this.isGameExcludedForTenant(
      gameId,
      tenantId,
    );

    if (tenantExclusion.isExcluded) {
      return {
        hasAccess: false,
        reason: tenantExclusion.reason,
      };
    }

    // 2. Verificar si existe una restricción activa para este jugador y juego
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

    // 3. Verificar si el productor del juego está restringido para este jugador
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
  async getPlayerFavoritegames(
    playerId: string,
    deviceType: RestrictionDeviceType,
    tenantId?: string,
  ) {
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
    const { restrictedGameIds, restrictedProducerIds } =
      await this.getMergedRestrictions(tenantId, deviceType, playerId);

    return favoriteGames.filter((fg) => {
      if (!fg.game) return false;

      // Verificar si el juego está restringido
      if (restrictedGameIds.includes(fg.game.id)) return false;

      // Verificar si el productor está restringido
      if (
        fg.game.producerId &&
        restrictedProducerIds.includes(fg.game.producerId)
      ) {
        return false;
      }

      return true;
    });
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

  async getFeaturedGames(
    tenantId: string,
    deviceType?: RestrictionDeviceType,
    playerId?: string,
  ) {
    // 1. Obtener restricciones
    let restrictedGameIds: string[] = [];
    let restrictedProducerIds: string[] = [];

    const restrictions = await this.getMergedRestrictions(
      tenantId,
      deviceType,
      playerId,
    );
    restrictedGameIds = restrictions.restrictedGameIds;
    restrictedProducerIds = restrictions.restrictedProducerIds;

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
      orderBy: [{ position: 'asc' }, { createdAt: 'desc' }],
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
    return this.prisma.$transaction(async (tx) => {
      const [maxResult, total] = await Promise.all([
        tx.featuredGame.aggregate({
          where: { tenantId: dto.tenantId },
          _max: { position: true },
        }),
        tx.featuredGame.count({ where: { tenantId: dto.tenantId } }),
      ]);
      const base = maxResult._max.position ?? total;
      const nextPosition = base + 1;

      return tx.featuredGame.create({
        data: {
          ...dto,
          position: nextPosition,
        },
      });
    });
  }

  removeFeatureGame(featuredGameId: string) {
    return this.prisma.featuredGame.delete({
      where: { id: featuredGameId },
    });
  }

  async reorderFeaturedGames(
    tenantId: string,
    items: { id: string; position: number }[],
  ) {
    if (!items.length) {
      throw new BadRequestException('Items must not be empty');
    }

    const featuredGames = await this.prisma.featuredGame.findMany({
      where: { tenantId },
      select: { id: true, position: true, createdAt: true },
      orderBy: [{ position: 'asc' }, { createdAt: 'desc' }],
    });

    if (!featuredGames.length) return [];

    const existingIds = new Set(featuredGames.map((game) => game.id));
    const seenIds = new Set<string>();
    const seenPositions = new Set<number>();

    for (const item of items) {
      if (!existingIds.has(item.id)) {
        throw new BadRequestException(
          `Featured game does not belong to tenant: ${item.id}`,
        );
      }
      if (seenIds.has(item.id)) {
        throw new BadRequestException(`Duplicate featured game id: ${item.id}`);
      }
      if (seenPositions.has(item.position)) {
        throw new BadRequestException(
          `Duplicate position provided: ${item.position}`,
        );
      }
      seenIds.add(item.id);
      seenPositions.add(item.position);
    }

    const orderedProvided = [...items].sort(
      (left, right) => left.position - right.position,
    );
    // Items missing in the request are appended at the end preserving current order.
    const missing = featuredGames.filter((game) => !seenIds.has(game.id));
    missing.sort((left, right) => {
      const leftPosition = left.position ?? Number.MAX_SAFE_INTEGER;
      const rightPosition = right.position ?? Number.MAX_SAFE_INTEGER;
      if (leftPosition !== rightPosition) return leftPosition - rightPosition;
      return right.createdAt.getTime() - left.createdAt.getTime();
    });

    const orderedIds = [
      ...orderedProvided.map((item) => item.id),
      ...missing.map((item) => item.id),
    ];
    const updates = orderedIds.map((id, index) => ({
      id,
      position: index + 1,
    }));

    await this.prisma.$transaction(
      updates.map((item) =>
        this.prisma.featuredGame.update({
          where: { id: item.id },
          data: { position: item.position },
        }),
      ),
    );

    return this.getFeaturedGames(tenantId);
  }
}
