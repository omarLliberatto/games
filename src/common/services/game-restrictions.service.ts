import { Injectable, Logger } from '@nestjs/common';
import { firstValueFrom } from 'rxjs';

import { type RestrictionDeviceType } from '@common/types/device-type';

import { CoreHttpService } from './core-http.service';

export interface CheckGameAccessRequest {
  gameId: string;
  playerId?: string;
  deviceType?: RestrictionDeviceType;
}

export interface CheckGameAccessResponse {
  allowed: boolean;
  reason?: string;
}

export interface TenantGlobalStatusResponse {
  allGamesBlocked: boolean;
}

@Injectable()
export class GameRestrictionsService {
  private readonly logger = new Logger(GameRestrictionsService.name);

  constructor(private coreHttpService: CoreHttpService) {}

  async checkGameAccess(
    tenantId: string,
    params: CheckGameAccessRequest,
    authToken?: string,
  ): Promise<CheckGameAccessResponse> {
    try {
      const response = await firstValueFrom(
        this.coreHttpService.post<CheckGameAccessResponse>(
          '/game-restrictions/check-access',
          params,
          {
            headers: {
              'x-tenant-id': tenantId,
              ...(authToken && { Authorization: `Bearer ${authToken}` }),
            },
          },
        ),
      );

      console.log('Game access response:', response.data);
      return response.data;
    } catch (error) {
      this.logger.error(error.stack);

      return {
        allowed: false,
        reason: 'Service unavailable - denying access by default',
      };
    }
  }

  async getTenantGlobalStatus(
    tenantId: string,
  ): Promise<TenantGlobalStatusResponse> {
    try {
      const response = await firstValueFrom(
        this.coreHttpService.get<TenantGlobalStatusResponse>(
          '/game-restrictions/global-status',
          {
            headers: {
              'x-tenant-id': tenantId,
            },
          },
        ),
      );

      return response.data;
    } catch (error) {
      this.logger.error(error.stack);

      // Fail closed to avoid accepting bets when the tenant status
      // cannot be verified.
      return {
        allGamesBlocked: true,
      };
    }
  }
}
