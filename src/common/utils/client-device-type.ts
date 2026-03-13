import { Logger } from '@nestjs/common';
import { Request } from 'express';
import { ClientType } from '@prisma/client';
import { UAParser } from 'ua-parser-js';

import {
  mapRestrictionDeviceTypeToClientType,
  type RestrictionDeviceType,
} from '@common/types/device-type';

const logger = new Logger('ClientDeviceType');

export function getClientDeviceContext(
  request: Request,
  source?: string,
): {
  clientType: ClientType;
  restrictionDeviceType: RestrictionDeviceType;
} {
  const userAgent = request.headers['user-agent'];
  const normalizedUserAgent = Array.isArray(userAgent)
    ? userAgent.join(' | ')
    : userAgent;
  const parser = new UAParser(normalizedUserAgent);
  const result = parser.getResult();
  const parsedDeviceType = result.device.type;

  let restrictionDeviceType: RestrictionDeviceType = 'desktop';

  if (parsedDeviceType === 'tablet') {
    restrictionDeviceType = 'tablet';
  } else if (parsedDeviceType) {
    restrictionDeviceType = 'mobile';
  }

  const clientType = mapRestrictionDeviceTypeToClientType(
    restrictionDeviceType,
  );

  logger.log(
    `[${source || 'unknown'}] user-agent="${normalizedUserAgent || 'n/a'}" ` +
      `parsedDeviceType="${parsedDeviceType || 'unknown'}" ` +
      `clientType="${clientType}" restrictionDeviceType="${restrictionDeviceType}"`,
  );

  return {
    clientType,
    restrictionDeviceType,
  };
}

export function getClientDeviceType(request: Request, source?: string) {
  return getClientDeviceContext(request, source).clientType;
}

export function getRestrictionDeviceType(request: Request, source?: string) {
  return getClientDeviceContext(request, source).restrictionDeviceType;
}
