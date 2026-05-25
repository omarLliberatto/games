import { PrismaService } from '@db/prisma/prisma.service';
import { HttpService } from '@nestjs/axios';
import { Inject, Injectable } from '@nestjs/common';
import { ConfigType } from '@nestjs/config';
import { Decimal } from '@prisma/client/runtime/library';
import axios from 'axios';

import { config } from 'src/config';

export type WalletBalanceResponse = {
  balance?: string;
  currency?: string;
  walletId?: string;
  walletType?: string;
};
export type WalletTransactionResponse = {
  balance: string;
  id: string;
  type?: string;
};
export type WalletReferenceTransactionResponse = {
  referenceId: string;
  walletId: string;
  walletType: string;
  currency: string;
  balanceBefore: string;
  balanceAfter: string;
};
export type WalletDetailsResponse = {
  id: string;
  type: string;
  currency: string;
  playerId: string;
  tenantId: string;
};

export type WalletTransactionType =
  | 'BET'
  | 'WIN'
  | 'BET_REVERSAL'
  | 'WIN_REVERSAL';

export type WalletTransactionCategory = 'CASINO' | 'SPORTS' | 'OTHER';

export type BonusConversionsSummaryResponse = {
  data: Array<{ playerId: string; amount: number }>;
  rows?: Array<{
    date: string | null;
    currency: string | null;
    amount: number;
  }>;
  totalAmount: number;
};

@Injectable()
export class WalletsInternalService extends HttpService {
  constructor(
    @Inject(config.KEY) private env: ConfigType<typeof config>,
    private prisma: PrismaService,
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
      'x-internal-secret': `${this.env.wallets.INTERNAL_SECRET}`,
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
      `/internal/wallets/player/${playerId}/balance/${currency ?? 'current'}`,
      { headers: this.getInternalHeaders() },
    );
    return data;
  }

  async getMainBalance(playerId: string, currency?: string, tenantId?: string) {
    const { data } = await this.axiosRef.get<WalletBalanceResponse>(
      `/internal/wallets/player/${playerId}/main-balance/${currency}`,
      {
        headers: this.getInternalHeaders(),
        ...(tenantId ? { params: { tenantId } } : {}),
      },
    );
    return data;
  }

  async getWalletById(walletId: string) {
    const { data } = await this.axiosRef.get<WalletDetailsResponse>(
      `/internal/wallets/${walletId}`,
      { headers: this.getInternalHeaders() },
    );

    return data;
  }

  async getTransactionsByReferenceIds(
    referenceIds: string[],
    tenantId?: string,
  ) {
    if (referenceIds.length === 0) return [];

    const { data } = await this.axiosRef.post<
      WalletReferenceTransactionResponse[]
    >(
      '/internal/transactions/by-reference-ids',
      {
        referenceIds,
        ...(tenantId ? { tenantId } : {}),
      },
      { headers: this.getInternalHeaders() },
    );

    return data;
  }

  async transactionSimulate(
    tenantId: string,
    payload: {
      playerId: string;
      amount: string;
      type: WalletTransactionType;
      referenceId: string;
      gameId?: string;
      roundId?: string;
      walletId?: string;
      lockWithdraw?: boolean;
      description?: string;
      source?: string;
      category?: WalletTransactionCategory;
    },
  ) {
    const internalGameId = await this.prisma.game.findFirst({
      where: { externalId: payload.gameId },
      select: { id: true },
    });

    const requestBody = {
      ...payload,
      tenantId: tenantId,
      gameId: internalGameId.id,
    };

    const { data } = await this.axiosRef.post<WalletTransactionResponse>(
      'internal/transaction',
      requestBody,
      {
        headers: {
          ...this.getInternalHeaders(),
        },
      },
    );

    return data;
  }

  async getBonusConversionsSummary(params: {
    tenantId: string;
    dateFrom: Date;
    dateTo: Date;
    currency?: string;
    groupBy?: Array<'day' | 'month' | 'currency'>;
    timezone?: string;
  }) {
    const { data } = await this.axiosRef.post<BonusConversionsSummaryResponse>(
      '/transactions/internal/bonus-conversions/summary',
      {
        dateFrom: params.dateFrom.toISOString(),
        dateTo: params.dateTo.toISOString(),
        ...(params.currency ? { currency: params.currency } : {}),
        ...(params.groupBy ? { groupBy: params.groupBy } : {}),
        ...(params.timezone ? { timezone: params.timezone } : {}),
      },
      {
        headers: this.getInternalHeaders(),
        params: { tenantId: params.tenantId },
      },
    );

    return data;
  }

  extractBalance(data: WalletBalanceResponse) {
    return new Decimal(data.balance).toFixed(12);
  }
}
