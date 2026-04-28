export type RolloverEventType = 'BET' | 'BET_REVERSAL';
export type RolloverWalletType = 'BONUS' | 'REAL';

export interface RolloverEventPayload {
  playerId: string;
  tenantId: string;
  currency: string;
  gameId: string;
  gameCategory?: string | null;
  providerId?: string | null;
  roundId: string;
  transactionId: string;
  type: RolloverEventType;
  amount: number;
  finishedAt: string;
  walletType?: RolloverWalletType;
}
