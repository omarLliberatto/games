import { HttpService } from '@nestjs/axios';
import { Inject, Injectable } from '@nestjs/common';
import { ConfigType } from '@nestjs/config';
import axios from 'axios';

import { config } from 'src/config';

type WalletBalanceResponse = { balance?: number };
type WalletTransactionResponse =
  | WalletBalanceResponse
  | { wallet?: { balance?: number } };

export type WalletTransactionType =
  | 'BET'
  | 'WIN'
  | 'BET_REVERSAL'
  | 'WIN_REVERSAL';

@Injectable()
export class WalletsInternalService extends HttpService {
  constructor(@Inject(config.KEY) private env: ConfigType<typeof config>) {
    super(
      axios.create({
        baseURL: env.wallets.SERVICE_URL,
        timeout: 10000,
      }),
    );
  }

  private getInternalHeaders() {
    return {
      Authorization: `Internal ${this.env.wallets.INTERNAL_SECRET}`,
    };
  }

  async getBalance(playerId: string, currency: string) {
    const { data } = await this.axiosRef.get<WalletBalanceResponse>(
      `/internal/wallets/player/${playerId}/balance/${currency}`,
      { headers: this.getInternalHeaders() },
    );
    return data;
  }

  async recordGameEvent(payload: {
    playerId: string;
    amount: number;
    type: WalletTransactionType;
    referenceId: string;
    tenantId: string;
    gameId?: string;
    roundId?: string;
  }) {
    const { data } = await this.axiosRef.post<WalletTransactionResponse>(
      '/transactions/internal/record-game-event',
      payload,
      { headers: this.getInternalHeaders() },
    );
    return data;
  }

  extractBalance(
    data: WalletBalanceResponse | WalletTransactionResponse | null | undefined,
  ) {
    if (!data) return null;
    if (typeof (data as WalletBalanceResponse).balance === 'number')
      return (data as WalletBalanceResponse).balance as number;
    if (typeof (data as any).wallet?.balance === 'number')
      return (data as any).wallet.balance as number;
    return null;
  }
}
