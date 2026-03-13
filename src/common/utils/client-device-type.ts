import { Request } from 'express';
import { ClientType } from '@prisma/client';
import { UAParser } from 'ua-parser-js';

import {
  mapRestrictionDeviceTypeToClientType,
  type RestrictionDeviceType,
} from '@common/types/device-type';

export function getClientDeviceContext(request: Request): {
  clientType: ClientType;
  restrictionDeviceType: RestrictionDeviceType;
} {
  const userAgent = request.headers['user-agent'];
  const parser = new UAParser(userAgent);
  const result = parser.getResult();
  const parsedDeviceType = result.device.type;

  let restrictionDeviceType: RestrictionDeviceType = 'desktop';

  if (parsedDeviceType === 'tablet') {
    restrictionDeviceType = 'tablet';
  } else if (parsedDeviceType) {
    restrictionDeviceType = 'mobile';
  }

  return {
    clientType: mapRestrictionDeviceTypeToClientType(restrictionDeviceType),
    restrictionDeviceType,
  };
}

export function getClientDeviceType(request: Request) {
  return getClientDeviceContext(request).clientType;
}

export function getRestrictionDeviceType(request: Request) {
  return getClientDeviceContext(request).restrictionDeviceType;
}
