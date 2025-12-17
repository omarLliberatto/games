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
import { Prisma } from '@prisma/client';
import { GetCategoriesListDto } from './dtos/get-categories-list.dto';
import { CreatePlayerGameRestrictionDto } from './dtos/create-player-game-restriction.dto';
import { CreatePlayerProducerRestrictionDto } from './dtos/create-player-producer-restriction.dto';
import { GeolocationService } from 'src/geolocation/geolocation.service';
import { CreatePlayerFavoriteGameDto } from './dtos/create-player-favorite-game.dto';
import { CreateFeaturedGameDto } from './dtos/create-featured-game.dto copy';

@Injectable()
export class GamesRepository {
  constructor(
    private prisma: PrismaService,
    @Inject(config.KEY) private env: ConfigType<typeof config>,
    private geolocation: GeolocationService,
    private httpService: HttpService,
  ) {}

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
    let restrictedGameIds: Set<string> = new Set();
    let restrictedProducerIds: Set<string> = new Set();

    if (tenantId) {
      try {
        const [gameRestrictions, producerRestrictions] = await Promise.all([
          this.getGameRestrictionsFromCore(tenantId),
          this.getProducerRestrictionsFromCore(tenantId),
        ]);

        restrictedGameIds = new Set(gameRestrictions);
        restrictedProducerIds = new Set(producerRestrictions);
      } catch (error) {
        console.error('Error fetching restrictions from core:', error.message);
        // Continuar sin restricciones si falla la llamada
      }
    }

    // Aplicar restricciones al where
    if (restrictedGameIds.size > 0) {
      where.NOT = { id: { in: Array.from(restrictedGameIds) } };
    }

    if (restrictedProducerIds.size > 0) {
      if (where.NOT) {
        where.AND = [
          { NOT: { producerId: { in: Array.from(restrictedProducerIds) } } },
        ];
      } else {
        where.NOT = { producerId: { in: Array.from(restrictedProducerIds) } };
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

      console.log(
        'Game restrictions response from core:',
        JSON.stringify(response.data, null, 2),
      );

      // Manejar si response.data no es un array
      const restrictions = Array.isArray(response.data) ? response.data : [];

      // Filtrar solo los juegos que están activamente restringidos
      return restrictions
        .filter((restriction) => restriction.is_active && restriction.game_id)
        .map((restriction) => restriction.game_id);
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

      console.log(
        'Producer restrictions response from core:',
        JSON.stringify(response.data, null, 2),
      );

      // Manejar si response.data no es un array
      const restrictions = Array.isArray(response.data) ? response.data : [];

      // Filtrar solo los productores que están activamente restringidos
      return restrictions
        .filter(
          (restriction) => restriction.is_active && restriction.provider_id,
        )
        .map((restriction) => restriction.provider_id);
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
  getPlayerFavoritegames(playerId: string) {
    return this.prisma.playerFavoriteGames.findMany({
      where: { playerId },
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

  getPlayerFavoritegame(favoriteGameId: string) {
    return this.prisma.playerFavoriteGames.findUnique({
      where: { id: favoriteGameId },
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
    });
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

  // --- Tenant Featured Games ---
  getFeaturedGames(tenantId: string) {
    return this.prisma.featuredGame.findMany({
      where: { tenantId },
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

  getFeaturedGame(featuredGameId: string) {
    return this.prisma.featuredGame.findUnique({
      where: { id: featuredGameId },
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
