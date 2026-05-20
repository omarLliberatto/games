import { ClientType } from '@prisma/client';

import { type RestrictionDeviceType } from '@common/types/device-type';

export interface CreateSessionForUserParams {
  gameId: string;
  playerIp: string;
  playerId: string;
  clientType: ClientType;
  restrictionDeviceType: RestrictionDeviceType;
  locale?: string;
  tenantId?: string;
  returnUrl?: string;
  depositUrl?: string;
}
