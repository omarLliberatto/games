import { ClientType } from '@prisma/client';

export type RestrictionDeviceType = 'desktop' | 'mobile' | 'tablet';

export function mapRestrictionDeviceTypeToClientType(
  deviceType: RestrictionDeviceType,
): ClientType {
  if (deviceType === 'desktop') {
    return ClientType.desktop;
  }

  return ClientType.mobile;
}

export function mapClientTypeToRestrictionDeviceType(
  clientType: ClientType,
): RestrictionDeviceType {
  if (clientType === ClientType.desktop) {
    return 'desktop';
  }

  return 'mobile';
}
