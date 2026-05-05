import {
  BadRequestException,
  HttpException,
  Inject,
  Injectable,
  InternalServerErrorException,
  Logger,
  ForbiddenException,
} from '@nestjs/common';
import { ConfigType } from '@nestjs/config';
import { catchError, lastValueFrom, map } from 'rxjs';
import { config } from 'src/config';

import { PlayersService } from '@common/services/players.service';
import { SoftSwissHttpService } from '@common/services/softswiss-http.service';
import { GameRestrictionsService } from '@common/services/game-restrictions.service';
import { type Player } from '@common/types/player';
import { type RestrictionDeviceType } from '@common/types/device-type';

import { GamesRepository } from './games.repository';
import { AuditService } from 'src/audit/audit.service';
import { PrismaService } from 'src/database/prisma/prisma.service';
import { CreateSessionForUserParams } from './types/create-session-for-user';
import { PaginatedGamesDto } from './dtos/paginated-games.dto';
import { GetCategoriesListDto } from './dtos/get-categories-list.dto';
import { CreatePlayerGameRestrictionDto } from './dtos/create-player-game-restriction.dto';
import { CreatePlayerProducerRestrictionDto } from './dtos/create-player-producer-restriction.dto';
import { CreatePlayerFavoriteGameDto } from './dtos/create-player-favorite-game.dto';
import { CreateFeaturedGameDto } from './dtos/create-featured-game.dto copy';
import { GetPlayerTransactionsDto } from './dtos/get-player-transactions.dto';
import { GetPlayerPromoTransactionsDto } from './dtos/get-player-promo-transactions.dto';
import { GetPlayerGameSessionsDto } from './dtos/get-player-game-sessions.dto';
import { ReorderFeaturedGamesDto } from './dtos/reorder-featured-games.dto';
import { GetLastPlayedGamesDto } from './dtos/get-last-played-games.dto';
import { GetPlayersTransactionsSummaryDto } from './dtos/get-players-transactions-summary.dto';
import { RolloverMetadataRequestDto } from './dtos/rollover-metadata.dto';

export type LaunchGameAccount = {
  id: string;
  firstname: string;
  lastname: string;
  nickname: string;
  date_of_birth: string;
  registered_at: string;
  country: string;
  tags: string[];
  currency: string;
};

@Injectable()
export class GamesService {
  private logger = new Logger(GamesService.name);

  constructor(
    private http: SoftSwissHttpService,
    private playersService: PlayersService,
    private gamesRepository: GamesRepository,
    private gameRestrictionsService: GameRestrictionsService,
    @Inject(config.KEY) private env: ConfigType<typeof config>,
    private readonly auditService: AuditService,
    private readonly prisma: PrismaService,
  ) {}

  findAll(
    params: PaginatedGamesDto,
    deviceType: RestrictionDeviceType,
    tenantId?: string,
    playerId?: string,
  ) {
    return this.gamesRepository.findAll(
      params,
      params.excludeFeatured,
      deviceType,
      tenantId,
      playerId,
    );
  }

  findById(
    gameId: string,
    tenantId?: string,
    deviceType?: RestrictionDeviceType,
    playerId?: string,
  ) {
    return this.gamesRepository.findByIdBBlocked(
      gameId,
      tenantId,
      deviceType,
      playerId,
    );
  }

  searchInternal(term: string) {
    return this.gamesRepository.searchInternal(term);
  }

  getCategories(params: GetCategoriesListDto) {
    return this.gamesRepository.getCategories(params);
  }

  getRolloverMetadata(body: RolloverMetadataRequestDto) {
    return this.gamesRepository.getRolloverMetadata(body);
  }

  getDemoLauncher(
    gameId: string,
    playerIP: string,
    clientType: 'desktop' | 'mobile',
  ) {
    const payload = {
      casino_id: this.env.softswiss.CASINO_ID,
      game: gameId,
      locale: 'es',
      ip: playerIP,
      client_type: clientType,
      urls: {
        return_url: process.env.GAMES_LIST_URL,
      },
      jurisdiction: 'EE',
    };

    return this.http.post('/v2/casino_a8r.Launcher/Demo', payload).pipe(
      catchError((error) => {
        console.error(error.response.data);
        throw error;
      }),
    );
  }

  async getRealLauncher(
    params: CreateSessionForUserParams,
    tenantId: string,
  ) {
    this.logger.log(
      `[LAUNCH] service start ${JSON.stringify({
        gameId: params.gameId,
        playerId: params.playerId,
        tenantId,
        clientType: params.clientType,
        restrictionDeviceType: params.restrictionDeviceType,
        playerIp: params.playerIp,
        locale: params.locale,
      })}`,
    );

    const player = await this.playersService.getById(params.playerId, tenantId);
    this.logger.log(
      `[LAUNCH] player resolved ${JSON.stringify({
        playerId: player.id,
        tenantId,
        verificationLevel: player.verificationLevel,
        country: player.country,
        currency: player.currency,
        dateOfBirthValid: !Number.isNaN(player.date_of_birth.getTime()),
        registeredAtValid: !Number.isNaN(player.registered_at.getTime()),
      })}`,
    );

    this.playersService.assertKycLevelOneApproved(player.verificationLevel);

    // Validar acceso al juego usando el servicio de core
    this.logger.log(
      `[LAUNCH] checking core game access ${JSON.stringify({
        gameId: params.gameId,
        playerId: player.id,
        tenantId,
        deviceType: params.restrictionDeviceType,
      })}`,
    );
    const accessCheck = await this.gameRestrictionsService.checkGameAccess(
      tenantId,
      {
        gameId: params.gameId,
        playerId: player.id,
        deviceType: params.restrictionDeviceType,
      },
    );
    this.logger.log(
      `[LAUNCH] core game access result ${JSON.stringify({
        gameId: params.gameId,
        playerId: player.id,
        tenantId,
        allowed: accessCheck.allowed,
        reason: accessCheck.reason,
      })}`,
    );

    if (!accessCheck.allowed) {
      throw new ForbiddenException(accessCheck.reason || 'Game is restricted');
    }

    this.logger.log(
      `[LAUNCH] checking local game access ${JSON.stringify({
        gameId: params.gameId,
        playerId: player.id,
        tenantId,
        deviceType: params.restrictionDeviceType,
      })}`,
    );
    const checkAccessInGames = await this.checkAccessInGames(
      player.id,
      params.gameId,
      tenantId,
      params.restrictionDeviceType,
    );
    this.logger.log(
      `[LAUNCH] local game access result ${JSON.stringify({
        gameId: params.gameId,
        playerId: player.id,
        tenantId,
        hasAccess: checkAccessInGames.hasAccess,
        reason: checkAccessInGames.reason,
      })}`,
    );

    if (!checkAccessInGames.hasAccess) {
      throw new ForbiddenException(
        checkAccessInGames.reason || 'Game is restricted',
      );
    }

    this.logger.log(
      `[LAUNCH] creating session ${JSON.stringify({
        gameId: params.gameId,
        playerId: player.id,
        tenantId,
        playerIp: params.playerIp,
      })}`,
    );
    const session = await this.gamesRepository.createSessionForPlayer({
      ...params,
      playerId: player.id,
      tenantId: tenantId,
    });
    this.logger.log(
      `[LAUNCH] session created ${JSON.stringify({
        sessionId: session.id,
        gameId: session.gameId,
        externalGameId: session.game.externalId,
        playerCountry: session.playerCountry,
        playerId: session.playerId,
        tenantId: session.tenantId,
      })}`,
    );

    const account = this.buildLaunchAccount(player);

    const payload = {
      casino_id: this.env.softswiss.CASINO_ID,
      game: session.game.externalId,
      locale: params.locale ?? 'es',
      ip: params.playerIp,
      client_type: params.clientType,
      urls: {
        return_url: process.env.GAMES_LIST_URL,
        deposit_url: process.env.GAMES_LIST_URL,
      },
      account,
      jurisdiction: account.country,
      session_id: session.id,
    };

    this.logger.log(
      `[LAUNCH] softswiss request ${JSON.stringify({
        endpoint: '/v2/casino_a8r.Launcher/Real',
        casinoIdConfigured: Boolean(this.env.softswiss.CASINO_ID),
        hostConfigured: Boolean(this.env.softswiss.HOST),
        returnUrlConfigured: Boolean(process.env.GAMES_LIST_URL),
        depositUrlConfigured: Boolean(process.env.GAMES_LIST_URL),
        game: payload.game,
        clientType: payload.client_type,
        jurisdiction: payload.jurisdiction,
        sessionId: payload.session_id,
        ip: payload.ip,
        locale: payload.locale,
        account: {
          id: account.id,
          country: account.country,
          currency: account.currency,
          hasFirstname: Boolean(account.firstname),
          hasLastname: Boolean(account.lastname),
          hasNickname: Boolean(account.nickname),
          tagsCount: account.tags.length,
          dateOfBirthValid: Boolean(account.date_of_birth),
          registeredAtValid: Boolean(account.registered_at),
        },
      })}`,
    );

    return lastValueFrom(
      this.http.post('/v2/casino_a8r.Launcher/Real', payload).pipe(
        map((response) => {
          this.logger.log(
            `[LAUNCH] softswiss success ${JSON.stringify({
              status: response.status,
              hasLaunchUrl: Boolean(
                response.data?.launch_url || response.data?.launchUrl,
              ),
              responseKeys:
                response.data && typeof response.data === 'object'
                  ? Object.keys(response.data)
                  : [],
            })}`,
          );
          return response.data;
        }),
        catchError((error) => {
          const status = error.response?.status ?? 500;
          const message = this.getProviderErrorMessage(
            error.response?.data,
            'Error launching real game',
          );

          this.logger.error(
            `[LAUNCH] softswiss error ${JSON.stringify({
              status,
              message: error.message,
              responseData: error.response?.data,
              responseHeaders: error.response?.headers,
            })}`,
          );

          throw new HttpException({ message }, status);
        }),
      ),
    );
  }

  private buildLaunchAccount(player: Player): LaunchGameAccount {
    const fullnameParts = player.fullname.trim().split(/\s+/).filter(Boolean);
    const firstname =
      player.firstname?.trim() ||
      fullnameParts[0] ||
      player.nickname?.trim() ||
      player.username?.trim() ||
      '';
    const lastname =
      player.lastname?.trim() ||
      fullnameParts.slice(1).join(' ') ||
      firstname;
    const nickname =
      player.nickname?.trim() || player.username?.trim() || firstname;
    const country = player.country?.trim().toUpperCase() || '';
    const currency = player.currency?.trim().toUpperCase() || '';

    const account: LaunchGameAccount = {
      id: player.id,
      firstname,
      lastname,
      nickname,
      date_of_birth: this.formatLaunchDate(
        player.date_of_birth,
        'date_of_birth',
      ),
      registered_at: this.formatLaunchDate(
        player.registered_at,
        'registered_at',
        player.createdAt,
      ),
      country,
      tags: [],
      currency,
    };

    this.assertLaunchAccount(account);

    return account;
  }

  private assertLaunchAccount(account: LaunchGameAccount) {
    const missingFields = [
      ['id', account.id],
      ['firstname', account.firstname],
      ['lastname', account.lastname],
      ['nickname', account.nickname],
      ['date_of_birth', account.date_of_birth],
      ['registered_at', account.registered_at],
      ['country', account.country],
      ['currency', account.currency],
    ]
      .filter(([, value]) => !value)
      .map(([field]) => field);

    if (missingFields.length > 0) {
      throw new BadRequestException(
        `Player is missing launch account fields: ${missingFields.join(', ')}`,
      );
    }
  }

  private formatLaunchDate(value: Date, fieldName: string, fallback?: Date) {
    const date = this.getValidDate(value) ?? this.getValidDate(fallback);

    if (!date) {
      throw new BadRequestException(`Player ${fieldName} is invalid`);
    }

    return date.toISOString();
  }

  private getValidDate(value?: Date) {
    const date = value instanceof Date ? value : value ? new Date(value) : null;

    if (!date || Number.isNaN(date.getTime())) {
      return null;
    }

    return date;
  }

  private getProviderErrorMessage(data: unknown, fallback: string) {
    if (typeof data === 'string') {
      return data;
    }

    if (!data || typeof data !== 'object') {
      return fallback;
    }

    const response = data as {
      message?: unknown;
      msg?: unknown;
      meta?: { api_message?: unknown };
    };

    if (typeof response.msg === 'string') {
      return response.msg;
    }

    if (typeof response.meta?.api_message === 'string') {
      return response.meta.api_message;
    }

    if (typeof response.message === 'string') {
      return response.message;
    }

    if (Array.isArray(response.message)) {
      return response.message.join(', ');
    }

    return fallback;
  }

  getPlayerTransactions(
    playerId: string,
    tenantId: string,
    filters: GetPlayerTransactionsDto,
  ) {
    return this.gamesRepository.getPlayerTransactions(
      playerId,
      tenantId,
      filters,
    );
  }

  getPlayersTransactionsSummary(
    tenantId: string,
    filters: GetPlayersTransactionsSummaryDto,
  ) {
    return this.gamesRepository.getPlayersTransactionsSummary(
      tenantId,
      filters,
    );
  }

  getPlayerPromoTransactions(
    playerId: string,
    tenantId: string,
    filters: GetPlayerPromoTransactionsDto,
  ) {
    return this.gamesRepository.getPlayerPromoTransactions(
      playerId,
      tenantId,
      filters,
    );
  }

  getPlayerGameSessions(
    playerId: string,
    tenantId: string,
    filters: GetPlayerGameSessionsDto,
  ) {
    return this.gamesRepository.getPlayerGameSessions(
      playerId,
      tenantId,
      filters,
    );
  }

  getLastPlayedGames(
    playerId: string,
    tenantId: string,
    filters: GetLastPlayedGamesDto,
    deviceType: RestrictionDeviceType,
  ) {
    return this.gamesRepository.getLastPlayedGames(
      playerId,
      tenantId,
      filters,
      deviceType,
    );
  }

  async getPlayerBonusMetrics(
    playerId: string,
    tenantId: string,
    currency: string,
    isLifetime = false,
    durationValue?: number,
    durationUnit?: 'DAYS' | 'WEEKS' | 'MONTHS' | 'YEARS',
  ) {
    const endDate = new Date();
    const startDate = isLifetime
      ? new Date(0)
      : this.calculateStartDate(endDate, durationValue ?? 1, durationUnit);

    try {
      const { totalWagered, ggr } =
        await this.gamesRepository.getPlayerBonusMetrics(
          playerId,
          tenantId,
          currency,
          startDate,
          endDate,
        );

      return {
        totalWagered,
        ggr,
        startDate,
        endDate,
        periodDays: durationValue,
      };
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }

      throw new InternalServerErrorException(
        'Error fetching player bonus metrics',
      );
    }
  }

  private calculateStartDate(
    endDate: Date,
    durationValue: number,
    durationUnit?: 'DAYS' | 'WEEKS' | 'MONTHS' | 'YEARS',
  ) {
    const startDate = new Date(endDate.getTime());

    switch (durationUnit) {
      case 'WEEKS':
        startDate.setUTCDate(startDate.getUTCDate() - durationValue * 7);
        break;
      case 'MONTHS':
        startDate.setUTCMonth(startDate.getUTCMonth() - durationValue);
        break;
      case 'YEARS':
        startDate.setUTCFullYear(startDate.getUTCFullYear() - durationValue);
        break;
      case 'DAYS':
      default:
        startDate.setUTCDate(startDate.getUTCDate() - durationValue);
        break;
    }

    return startDate;
  }

  getPlayerTransactionsExport(
    playerId: string,
    tenantId: string,
    filters: GetPlayerTransactionsDto,
  ) {
    return this.gamesRepository.getPlayerTransactionsExport(
      playerId,
      tenantId,
      filters,
    );
  }

  getPlayerPromoTransactionsExport(
    playerId: string,
    tenantId: string,
    filters: GetPlayerPromoTransactionsDto,
  ) {
    return this.gamesRepository.getPlayerPromoTransactionsExport(
      playerId,
      tenantId,
      filters,
    );
  }

  getPlayerGameSessionsExport(
    playerId: string,
    tenantId: string,
    filters: GetPlayerGameSessionsDto,
  ) {
    return this.gamesRepository.getPlayerGameSessionsExport(
      playerId,
      tenantId,
      filters,
    );
  }

  // --- MÉTODOS AÑADIDOS PARA RESTRICCIONES DE JUGADOR ---

  // Game Restrictions
  getPlayerGameRestrictions(playerId: string, tenantId: string) {
    return this.gamesRepository.getPlayerGameRestrictions(playerId, tenantId);
  }

  addPlayerGameRestriction(dto: CreatePlayerGameRestrictionDto) {
    return this.gamesRepository.addPlayerGameRestriction(dto);
  }

  removePlayerGameRestriction(restrictionId: string) {
    return this.gamesRepository.removePlayerGameRestriction(restrictionId);
  }

  /**
   * Verifica si un jugador tiene acceso a un juego
   * @param playerId ID del jugador
   * @param gameId ID del juego
   * @param tenantId ID del tenant
   * @returns Objeto con hasAccess y reason opcional
   */
  checkAccessInGames(
    playerId: string,
    gameId: string,
    tenantId: string,
    deviceType?: RestrictionDeviceType,
  ) {
    return this.gamesRepository.checkAccessInGames(
      playerId,
      gameId,
      tenantId,
      deviceType,
    );
  }

  // Producer Restrictions
  getPlayerProducerRestrictions(playerId: string, tenantId: string) {
    return this.gamesRepository.getPlayerProducerRestrictions(
      playerId,
      tenantId,
    );
  }

  addPlayerProducerRestriction(dto: CreatePlayerProducerRestrictionDto) {
    return this.gamesRepository.addPlayerProducerRestriction(dto);
  }

  removePlayerProducerRestriction(restrictionId: string) {
    return this.gamesRepository.removePlayerProducerRestriction(restrictionId);
  }

  // --- AÑADIDO: Método para buscar productores ---
  getProducers() {
    return this.gamesRepository.getProducers();
  }

  getPlayerFavoriteGames(
    playerId: string,
    deviceType: RestrictionDeviceType,
    tenantId?: string,
  ) {
    return this.gamesRepository.getPlayerFavoritegames(
      playerId,
      deviceType,
      tenantId,
    );
  }

  getPlayerFavoriteGame(favoriteGameId: string, tenantId?: string) {
    return this.gamesRepository.getPlayerFavoritegame(favoriteGameId, tenantId);
  }

  addPlayerFavoriteGame(dto: CreatePlayerFavoriteGameDto) {
    return this.gamesRepository.addPlayerFavoriteGame(dto);
  }

  removePlayerFavoriteGame(favoritGameId: string) {
    return this.gamesRepository.removePlayerFavoriteGame(favoritGameId);
  }

  getFeaturedGames(
    tenantId: string,
    deviceType: RestrictionDeviceType,
    playerId?: string,
  ) {
    return this.gamesRepository.getFeaturedGames(
      tenantId,
      deviceType,
      playerId,
    );
  }

  getFeaturedGame(featuredGameId: string, tenantId?: string) {
    return this.gamesRepository.getFeaturedGame(featuredGameId, tenantId);
  }

  async addFeaturedGame(
    dto: CreateFeaturedGameDto,
    actorId?: string | null,
    ipAddress?: string | null,
  ) {
    const actor = actorId || 'unknown';

    try {
      const currentCount = await this.prisma.featuredGame.count({
        where: { tenantId: dto.tenantId },
      });

      const created = await this.gamesRepository.addFeatureGame(dto);

      const newPosition = currentCount + 1;

      await this.auditService.logSignificantEvent({
        tableName: 'featured_games',
        recordId: created.id,
        action: 'CREATE',
        userId: actor,
        reason: 'GAME_ORDER_CHANGED',
        ipAddress,
        oldData: null,
        newData: {
          tenantId: dto.tenantId,
          gameId: dto.gameId,
          featuredGameId: created.id,
          previousPosition: null,
          newPosition,
          totalFeaturedAfter: newPosition,
          changeType: 'ADD_FEATURED',
          result: 'SUCCESS',
        },
      });

      return created;
    } catch (error) {
      const status =
        error instanceof HttpException
          ? error.getStatus()
          : 500;
      const message =
        error instanceof Error ? error.message : 'Error desconocido';

      await this.auditService.logSignificantEvent({
        tableName: 'featured_games',
        recordId: dto.gameId || 'n/a',
        action: 'CREATE',
        userId: actor,
        reason: 'GAME_ORDER_CHANGED_FAILED',
        ipAddress,
        oldData: null,
        newData: {
          tenantId: dto.tenantId,
          gameId: dto.gameId,
          changeType: 'ADD_FEATURED',
          result: 'FAILURE',
          errorStatus: status,
          errorMessage: message,
        },
      });

      throw error;
    }
  }

  async removeFeaturedGame(
    featuredGameId: string,
    actorId?: string | null,
    ipAddress?: string | null,
  ) {
    const actor = actorId || 'unknown';

    let oldFeatured: any = null;
    let previousPosition: number | null = null;

    try {
      oldFeatured = await this.prisma.featuredGame.findUnique({
        where: { id: featuredGameId },
      });

      if (!oldFeatured) {
        throw new HttpException('Featured game no encontrado', 404);
      }

      const olderCount = await this.prisma.featuredGame.count({
        where: {
          tenantId: oldFeatured.tenantId,
          createdAt: { gt: oldFeatured.createdAt },
        },
      });
      previousPosition = olderCount + 1;

      const removed = await this.gamesRepository.removeFeatureGame(
        featuredGameId,
      );

      await this.auditService.logSignificantEvent({
        tableName: 'featured_games',
        recordId: featuredGameId,
        action: 'DELETE',
        userId: actor,
        reason: 'GAME_ORDER_CHANGED',
        ipAddress,
        oldData: {
          tenantId: oldFeatured.tenantId,
          gameId: oldFeatured.gameId,
          featuredGameId,
          previousPosition,
        },
        newData: {
          tenantId: oldFeatured.tenantId,
          gameId: oldFeatured.gameId,
          previousPosition,
          newPosition: null,
          changeType: 'REMOVE_FEATURED',
          result: 'SUCCESS',
        },
      });

      return removed;
    } catch (error) {
      const status =
        error instanceof HttpException ? error.getStatus() : 500;
      const message =
        error instanceof Error ? error.message : 'Error desconocido';

      await this.auditService.logSignificantEvent({
        tableName: 'featured_games',
        recordId: featuredGameId,
        action: 'DELETE',
        userId: actor,
        reason: 'GAME_ORDER_CHANGED_FAILED',
        ipAddress,
        oldData: oldFeatured
          ? {
              tenantId: oldFeatured.tenantId,
              gameId: oldFeatured.gameId,
              previousPosition,
            }
          : null,
        newData: {
          changeType: 'REMOVE_FEATURED',
          result: 'FAILURE',
          errorStatus: status,
          errorMessage: message,
        },
      });

      throw error;
    }
  }

  async reorderFeaturedGames(
    tenantId: string,
    dto: ReorderFeaturedGamesDto,
    actorId?: string | null,
    ipAddress?: string | null,
  ) {
    const actor = actorId || 'unknown';

    let before: { id: string; gameId: string; position: number | null }[] = [];

    try {
      before = await this.prisma.featuredGame.findMany({
        where: { tenantId },
        select: { id: true, gameId: true, position: true },
      });

      const result = await this.gamesRepository.reorderFeaturedGames(
        tenantId,
        dto.items,
      );

      const after = await this.prisma.featuredGame.findMany({
        where: { tenantId },
        select: { id: true, gameId: true, position: true },
      });

      const beforeMap = new Map(before.map((row) => [row.id, row]));
      const changes = after
        .map((row) => {
          const previous = beforeMap.get(row.id);
          return {
            id: row.id,
            gameId: row.gameId,
            previousPosition: previous?.position ?? null,
            newPosition: row.position ?? null,
          };
        })
        .filter((c) => c.previousPosition !== c.newPosition);

      await this.auditService.logSignificantEvent({
        tableName: 'featured_games',
        recordId: tenantId,
        action: 'UPDATE',
        userId: actor,
        reason: 'GAME_ORDER_REORDERED',
        ipAddress,
        oldData: {
          tenantId,
          positions: before.map((row) => ({
            id: row.id,
            gameId: row.gameId,
            position: row.position,
          })),
        },
        newData: {
          tenantId,
          changeType: 'REORDER',
          requestedItems: dto.items,
          changes,
          totalChanged: changes.length,
          totalFeatured: after.length,
          positions: after.map((row) => ({
            id: row.id,
            gameId: row.gameId,
            position: row.position,
          })),
          result: 'SUCCESS',
        },
      });

      return result;
    } catch (error) {
      const status =
        error instanceof HttpException ? error.getStatus() : 500;
      const message =
        error instanceof Error ? error.message : 'Error desconocido';

      await this.auditService.logSignificantEvent({
        tableName: 'featured_games',
        recordId: tenantId,
        action: 'UPDATE',
        userId: actor,
        reason: 'GAME_ORDER_REORDERED_FAILED',
        ipAddress,
        oldData: {
          tenantId,
          positions: before.map((row) => ({
            id: row.id,
            gameId: row.gameId,
            position: row.position,
          })),
        },
        newData: {
          tenantId,
          changeType: 'REORDER',
          requestedItems: dto.items,
          result: 'FAILURE',
          errorStatus: status,
          errorMessage: message,
        },
      });

      throw error;
    }
  }

  async getPublicFeaturedGames(
    tenantId: string,
    deviceType?: string,
    playerId?: string,
  ) {
    const featured = await this.gamesRepository.getFeaturedGames(
      tenantId,
      undefined,
      playerId,
    );

    let games = featured.map((f) => {
      const g = f.game as typeof f.game & {
        isBlocked: boolean;
        blockReason?: string;
        restrictionType?: string;
      };
      return {
        id: g.id,
        title: g.title,
        producer: g.producer?.name,
        image: g.thumbnails,
        category: g.category,
        devices: g.devices || [],
        isBlocked: g.isBlocked,
        blockReason: g.blockReason,
        restrictionType: g.restrictionType,
      };
    });

    if (deviceType) {
      const target = deviceType.toLowerCase();
      games = games.filter(
        (g) =>
          Array.isArray(g.devices) &&
          g.devices.some((d) => d.toLowerCase() === target),
      );
    }

    return games;
  }
}
