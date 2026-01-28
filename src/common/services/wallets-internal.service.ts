import { PrismaService } from '@db/prisma/prisma.service';
import { HttpService } from '@nestjs/axios';
import { Inject, Injectable } from '@nestjs/common';
import { ConfigType } from '@nestjs/config';
import axios from 'axios';

import { config } from 'src/config';

type WalletBalanceResponse = { balance?: number };
type WalletTransactionResponse = { balance: number };

export type WalletTransactionType =
  | 'BET'
  | 'WIN'
  | 'BET_REVERSAL'
  | 'WIN_REVERSAL';

@Injectable()
export class WalletsInternalService extends HttpService {
  constructor(
    @Inject(config.KEY) private env: ConfigType<typeof config>,
    private prisma: PrismaService
  ) {
    super(
      axios.create({
        baseURL: env.wallets.SERVICE_URL,
        timeout: 10000,
      }),
    );
  }

  private getInternalHeaders() {
    return {
      "x-internal-secret": `${this.env.wallets.INTERNAL_SECRET}`,
    };
  }

  async getBalance(playerId: string, currency: string) {
    const he = this.getInternalHeaders()
    console.log('INTERNAL HEADERS', he)
    
    const { data } = await this.axiosRef.get<WalletBalanceResponse>(
      `/internal/wallets/player/${playerId}/balance/${currency}`,
      { headers: this.getInternalHeaders() },
    );
    return data;
  }

  async transactionSimulate(
    tenantId: string,
    payload: {
      playerId: string;
      amount: number;
      type: WalletTransactionType;
      referenceId: string;
      gameId?: string;
      roundId?: string;
    }
) {
    const internalGameId = await this.prisma.game.findFirst({
      where: { externalId: payload.gameId },
      select: { id: true }
    })

    console.log('INTERNAL GAME', internalGameId.id, 'FOR GAME', payload.gameId)

    const { data } = await this.axiosRef.post<WalletTransactionResponse>(
      'internal/transaction',
      {
        ...payload,
        tenantId: tenantId,
        gameId: internalGameId.id,
      },
      { headers: {
        ...this.getInternalHeaders(),
        'x-tenant-id': tenantId,
      }},
    );

    console.log('TRANSACTION RESPONSE', data)
    return data;
  }

  extractBalance(
    data: WalletBalanceResponse,
  ) {
    return data.balance
  }
}
