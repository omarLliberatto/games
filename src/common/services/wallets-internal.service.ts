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
    const { data } = await this.axiosRef.post<WalletTransactionResponse>(
      'wallets/transactions/simulate',
      payload,
      { headers: {
        ...this.getInternalHeaders(),
        'x-tenant-id': tenantId,
      }},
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
