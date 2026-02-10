export type RolloverEventType = 'BET' | 'BET_REVERSAL';

export interface RolloverEventPayload {
  playerId: string;
  tenantId: string;
  currency: string;
  gameId: string;
  providerId?: string | null;
  roundId: string;
  transactionId: string;
  type: RolloverEventType;
  amount: number;
  finishedAt: string;
}
