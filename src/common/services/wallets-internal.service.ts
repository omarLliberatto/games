import { PrismaService } from '@db/prisma/prisma.service';
import { HttpService } from '@nestjs/axios';
import { Inject, Injectable } from '@nestjs/common';
import { ConfigType } from '@nestjs/config';
import { Decimal } from '@prisma/client/runtime/library';
import axios from 'axios';

import { config } from 'src/config';

export type WalletBalanceResponse = { balance?: number, currency?: string };
export type WalletTransactionResponse = { balance: number, id: string };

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

  async getLastTransactionBalance(playerId: string, currency?: string) {
    const { data } = await this.axiosRef.get<WalletBalanceResponse>(
      `internal/wallets/player/${playerId}/balance/${currency}/last-game`,
      { headers: this.getInternalHeaders() },
    );
    return data;
  }

  async getBalance(playerId: string, currency?: string) {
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
      amount: Decimal;
      type: WalletTransactionType;
      referenceId: string;
      gameId?: string;
      roundId?: string;
      walletId?: string;
    }
  ) {
    const internalGameId = await this.prisma.game.findFirst({
      where: { externalId: payload.gameId },
      select: { id: true }
    })

    const requestBody = {
      ...payload,
      tenantId: tenantId,
      gameId: internalGameId.id,
    }

    console.log('SENDING TRANSACTION REQUEST', requestBody)

    const { data } = await this.axiosRef.post<WalletTransactionResponse>(
      'internal/transaction',
      requestBody,
      {
        headers: {
          ...this.getInternalHeaders(),
          'x-tenant-id': tenantId,
        }
      },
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
