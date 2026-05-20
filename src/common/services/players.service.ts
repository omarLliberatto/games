import { HttpService } from '@nestjs/axios';
import {
  ForbiddenException,
  Inject,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigType } from '@nestjs/config';
import axios from 'axios';

import { config } from 'src/config';
import { Player } from '@common/types/player';
import { WalletsInternalService } from './wallets-internal.service';

import {
  RestrictedGame,
  RestrictedProducer,
} from '@common/dtos/player-restrictions.dto';
import { PlayerData } from '@common/dtos/player-data.dto';

export interface TerminateGameSessionsPayload {
  tenantId: string;
  scope: 'PROVIDER_PLAYER' | 'PROVIDER_TENANT' | 'GAME_GLOBAL';
  reason: string;
  message: string;
  playerId?: string;
  providerId?: string;
  gameId?: string;
  syncBalanceBeforeClose: boolean;
}

export interface ResponsibleGamingEffectiveStatus {
  active?: boolean;
  status?: string | null;
  statusType?: string | null;
  status_type?: string | null;
  restrictionType?: string | null;
  restrictionEndsAt?: string | null;
  restriction_ends_at?: string | null;
  exclusionEndDate?: string | null;
  exclusion_end_date?: string | null;
  restrictionStartedAt?: string | null;
  restrictionReason?: string | null;
}

export interface FreespinAudienceRequest {
  tenantId: string;
  playerIds?: string[];
  segmentIds?: string[];
  categoryIds?: string[];
}

export interface FreespinAudienceResponse {
  playerIds: string[];
}

@Injectable()
export class PlayersService extends HttpService {
  private readonly logger = new Logger(PlayersService.name);

  constructor(
    @Inject(config.KEY) private env: ConfigType<typeof config>,
    private walletsService: WalletsInternalService,
  ) {
    super(
      axios.create({
        baseURL: env.players.SERVICE_URL,
        timeout: 10000,
      }),
    );
  }

  async terminateGameSessions(payload: TerminateGameSessionsPayload) {
    try {
      const { data } = await this.axiosRef.post(
        '/players/internal/game-sessions/terminate',
        payload,
        {
          headers: {
            'x-internal-secret': this.env.players.INTERNAL_SECRET,
          },
        },
      );
      return data;
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : 'Unknown error';
      this.logger.error(
        `Error terminating game sessions (${payload.scope}): ${errorMessage}`,
      );
      return null;
    }
  }

  async getPlayerData(playerId: string) {
    try {
      const { data } = await this.axiosRef.get<PlayerData>(
        `/players/internal/player/${playerId}`,
        {
          headers: {
            'x-internal-secret': this.env.players.INTERNAL_SECRET,
          },
        },
      );
      return data;
    } catch (error) {
      const status = error.response?.status;
      if (status === 404) {
        throw new NotFoundException('Player not found');
      }
      throw error;
    }
  }

  async getResponsibleGamingEffectiveStatus(
    playerId: string,
  ): Promise<ResponsibleGamingEffectiveStatus> {
    try {
      const { data } =
        await this.axiosRef.get<ResponsibleGamingEffectiveStatus>(
          `/players/internal/player/${playerId}/responsible-gaming/effective-status`,
          {
            headers: {
              'x-internal-secret': this.env.players.INTERNAL_SECRET,
            },
          },
        );
      return data ?? {};
    } catch (error) {
      const status = error.response?.status;
      if (status === 404) {
        throw new NotFoundException('Player not found');
      }
      throw error;
    }
  }

  async getById(playerId: string, tenantId: string): Promise<Player> {
    try {
      const { data } = await this.axiosRef.get(
        `/players/internal/player/${playerId}`,
        {
          headers: {
            'x-internal-secret': this.env.players.INTERNAL_SECRET,
          },
          params: { tenantId },
        },
      );

      const balanceResponse = await this.walletsService.getBalance(playerId);

      const balance =
        this.walletsService.extractBalance(balanceResponse) ?? '0';

      return {
        id: data.id,
        username: data.username ?? data.email ?? '',
        fullname: [data.firstName, data.lastName]
          .filter(Boolean)
          .join(' ')
          .trim(),
        firstname: data.firstName ?? '',
        lastname: data.lastName ?? '',
        nickname: data.nickName ?? '',
        country: data.country ?? '',
        balance,
        currency: balanceResponse.currency,
        verificationLevel: data.verificationLevel ?? 'LEVEL_0',
        createdAt: new Date(data.createdAt),
        updatedAt: new Date(data.updatedAt),
        date_of_birth: new Date(data.birthDate),
        registered_at: new Date(data.registeredAt),
      };
    } catch (error) {
      const status = error.response?.status;
      console.error('ERROR RESPONSE', error.response.data);
      if (status === 404) {
        throw new NotFoundException('Player not found');
      }

      if (status === 401 || status === 403) {
        throw new UnauthorizedException();
      }

      throw new InternalServerErrorException(
        'Error fetching player from core service',
      );
    }
  }

  async getFreespinAudiencePlayerIds(
    payload: FreespinAudienceRequest,
  ): Promise<FreespinAudienceResponse> {
    try {
      const { data } = await this.axiosRef.post<FreespinAudienceResponse>(
        '/players/internal/freespin-audience',
        payload,
        {
          headers: {
            'x-internal-secret': this.env.players.INTERNAL_SECRET,
          },
        },
      );

      return data;
    } catch (error) {
      const status = error.response?.status;
      if (status === 401 || status === 403) {
        throw new UnauthorizedException();
      }

      throw new InternalServerErrorException(
        'Error fetching freespin audience from players service',
      );
    }
  }

  async getRestrictedGames(playerId: string, tenantId: string) {
    return this.axiosRef.get<RestrictedGame[]>(
      `/players/internal/player/${playerId}/restrictions/games`,
      {
        headers: {
          'x-internal-secret': this.env.players.INTERNAL_SECRET,
        },
        params: { tenantId },
      },
    );
  }

  getRestrictedProducers(playerId: string, tenantId: string) {
    return this.axiosRef.get<RestrictedProducer[]>(
      `/players/internal/player/${playerId}/restrictions/producers`,
      {
        headers: {
          'x-internal-secret': this.env.players.INTERNAL_SECRET,
        },
        params: { tenantId },
      },
    );
  }

  assertKycLevelOneApproved(verificationLevel: string | null | undefined) {
    this.assertKycLevelApproved(verificationLevel, 'LEVEL_1');
  }

  assertKycLevelApproved(
    verificationLevel: string | null | undefined,
    requiredLevel: string | null | undefined,
  ) {
    const requiredRank = this.parseKycLevel(requiredLevel);
    if (requiredRank <= 0) {
      return;
    }

    if (this.parseKycLevel(verificationLevel) < requiredRank) {
      throw new ForbiddenException(
        requiredRank === 1
          ? 'KYC Level 1 approval is required before betting'
          : `KYC ${requiredLevel} approval is required before betting`,
      );
    }
  }

  private parseKycLevel(level: string | null | undefined): number {
    const match = level?.match(/LEVEL_(\d+)/);

    if (!match) {
      return 0;
    }

    return Number(match[1]) || 0;
  }
}
