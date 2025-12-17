import { Injectable, Logger } from '@nestjs/common';
import { CoreHttpService } from './core-http.service';
import { firstValueFrom } from 'rxjs';
import { ClientType } from '@prisma/client';

export interface CheckGameAccessRequest {
  gameId: string;
  playerId?: string;
  deviceType?: ClientType;
}

export interface CheckGameAccessResponse {
  allowed: boolean;
  reason?: string;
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
}
