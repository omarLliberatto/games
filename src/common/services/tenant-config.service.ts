import { Injectable, Logger } from '@nestjs/common';
import { firstValueFrom } from 'rxjs';

import { CoreHttpService } from './core-http.service';

interface TenantSessionConfigResponse {
  isIdentityVerificationRequiredBeforeBetting: boolean;
}

@Injectable()
export class TenantConfigService {
  private readonly logger = new Logger(TenantConfigService.name);

  constructor(private readonly coreHttpService: CoreHttpService) {}

  async isIdentityVerificationRequiredBeforeBetting(
    tenantId: string,
  ): Promise<boolean> {
    try {
      const response = await firstValueFrom(
        this.coreHttpService.get<TenantSessionConfigResponse>(
          '/public/config/session',
          {
            headers: {
              'x-tenant-id': tenantId,
            },
          },
        ),
      );

      return Boolean(
        response.data.isIdentityVerificationRequiredBeforeBetting,
      );
    } catch (error) {
      this.logger.error(
        `Error fetching tenant session config for tenant ${tenantId}`,
        error instanceof Error ? error.stack : String(error),
      );

      // Fail closed for betting access when tenant compliance cannot be verified.
      return true;
    }
  }
}
