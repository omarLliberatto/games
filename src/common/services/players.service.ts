import { HttpService } from '@nestjs/axios';
import {
  Inject,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigType } from '@nestjs/config';
import axios, { AxiosResponse } from 'axios';

import { config } from 'src/config';
import { Player } from '@common/types/player';
import { WalletsInternalService } from './wallets-internal.service';
import { Observable } from 'rxjs';

import {
  RestrictedGame,
  RestrictedProducer,
} from '@common/dtos/player-restrictions.dto';
import { PlayerData } from '@common/dtos/player-data.dto';

@Injectable()
export class PlayersService extends HttpService {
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

  async getById(playerId: string, authToken?: string): Promise<Player> {
    try {
      const { data } = await this.axiosRef.get(`/players/${playerId}`, {
        headers: {
          authorization: `Bearer ${authToken}`,
        },
      });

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

  async getRestrictedGames(playerId: string, tenantId: string) {
    return this.axiosRef.get<RestrictedGame[]>(
      `/players/${playerId}/restrictions/games`,
      {
        headers: {
          'x-tenant-id': tenantId,
        },
      },
    );
  }

  getRestrictedProducers(playerId: string, tenantId: string) {
    return this.axiosRef.get<RestrictedProducer[]>(
      `/players/${playerId}/restrictions/producers`,
      {
        headers: {
          'x-tenant-id': tenantId,
        },
      },
    );
  }
}
