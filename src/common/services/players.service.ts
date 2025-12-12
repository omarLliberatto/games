import { HttpService } from '@nestjs/axios';
import { Inject, Injectable, InternalServerErrorException, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { ConfigType } from '@nestjs/config';
import axios from 'axios';

import { config } from 'src/config';
import { Player } from '@common/types/player';
import { WalletsInternalService } from './wallets-internal.service';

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


  async getById(playerId: string, currency = 'USD', authToken?: string): Promise<Player> {
    try {
      const { data } = await this.axiosRef.get(`/players/${playerId}`, {
        headers: {
          authorization: `Bearer ${authToken}`
        },
      });

      console.log('PLAYER DATA', data)
  
      const balanceResponse = await this.walletsService.getBalance(
        playerId,
        currency,
      );

      console.log('BALANCE', balanceResponse)

      const balance = this.walletsService.extractBalance(balanceResponse) ?? 0;
  
      return {
        id: data.id,
        username: data.username ?? data.email ?? '',
        fullname: [data.firstName, data.lastName].filter(Boolean).join(' ').trim(),
        firstname: data.firstName ?? '',
        lastname: data.lastName ?? '',
        nickname: data.nickName ?? '',
        country: data.country ?? '',
        balance: Number(balance.toFixed ? balance.toFixed(12) : balance),
        currency,
        createdAt: new Date(data.createdAt),
        updatedAt: new Date(data.updatedAt),
        date_of_birth: new Date(data.birthDate),
        registered_at: new Date(data.registeredAt),
      };
    } catch (error) {
      const status = error.response?.status;
  

      console.log('ERROR RESPONSE', error.response.data)
      console.log(status)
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
}
