import { ClientType } from '@prisma/client';

export interface CreateSessionForUserParams {
  gameId: string;
  playerIp: string;
  playerId: string;
  clientType: ClientType;
  tenantId?: string;
}
