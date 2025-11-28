import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigType } from '@nestjs/config';
import { config } from 'src/config';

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
  ) {}

  async findAll(
    params: PaginatedGamesDto,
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
