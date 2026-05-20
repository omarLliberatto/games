import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigType } from '@nestjs/config';
import { firstValueFrom } from 'rxjs';

import { type RestrictionDeviceType } from '@common/types/device-type';
import { config } from 'src/config';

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

export interface TenantSessionConfigResponse {
  casinoMinKycLevel?: string;
}

@Injectable()
export class GameRestrictionsService {
  private readonly logger = new Logger(GameRestrictionsService.name);

  constructor(
    private coreHttpService: CoreHttpService,
    @Inject(config.KEY) private env: ConfigType<typeof config>,
  ) {}

  async checkGameAccess(
    tenantId: string,
    params: CheckGameAccessRequest,
  ): Promise<CheckGameAccessResponse> {
    try {
      const response = await firstValueFrom(
        this.coreHttpService.post<CheckGameAccessResponse>(
          '/game-restrictions/check-access',
          params,
          {
            headers: {
              'x-internal-secret': this.env.core.API_KEY,
            },
            params: { tenantId },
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
              'x-internal-secret': this.env.core.API_KEY,
            },
            params: { tenantId },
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

  async getCasinoMinKycLevel(tenantId: string): Promise<string> {
    try {
      const response = await firstValueFrom(
        this.coreHttpService.get<TenantSessionConfigResponse>(
          '/public/config/session',
          {
            params: { tenantId },
          },
        ),
      );

      return response.data?.casinoMinKycLevel || 'LEVEL_0';
    } catch (error) {
      this.logger.error(error.stack);

      return 'LEVEL_1';
    }
  }
}
