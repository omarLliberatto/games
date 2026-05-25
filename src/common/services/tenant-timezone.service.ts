import { HttpService } from '@nestjs/axios';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { firstValueFrom } from 'rxjs';

import { DEFAULT_TIMEZONE, isValidTimezone } from '../utils/timezone.util';

type CachedTimezone = {
  value: string;
  expiresAt: number;
};

@Injectable()
export class TenantTimezoneService {
  private readonly logger = new Logger(TenantTimezoneService.name);
  private readonly cache = new Map<string, CachedTimezone>();
  private readonly ttlMs = 60_000;

  constructor(
    private readonly http: HttpService,
    private readonly configService: ConfigService,
  ) {}

  async getTimezone(tenantId?: string | null): Promise<string> {
    if (!tenantId) return DEFAULT_TIMEZONE;

    const cached = this.cache.get(tenantId);
    if (cached && cached.expiresAt > Date.now()) return cached.value;

    const coreServiceUrl = this.configService.get<string>('CORE_SERVICE_URL')?.trim().replace(/\/+$/, '');
    if (!coreServiceUrl) return this.cacheValue(tenantId, DEFAULT_TIMEZONE);

    const internalApiSecret = this.configService.get<string>('INTERNAL_API_SECRET');
    const headers = internalApiSecret ? { 'X-Internal-Secret': internalApiSecret } : undefined;

    try {
      const { data } = await firstValueFrom(
        this.http.get<{ timezone?: string | null }>(`${coreServiceUrl}/tenants/internal/${tenantId}/settings`, {
          headers,
        }),
      );
      const timezone = data.timezone?.trim();
      return this.cacheValue(tenantId, timezone && isValidTimezone(timezone) ? timezone : DEFAULT_TIMEZONE);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(`No se pudo obtener timezone del tenant ${tenantId}. Usando UTC. ${message}`);
      return this.cacheValue(tenantId, DEFAULT_TIMEZONE);
    }
  }

  private cacheValue(tenantId: string, value: string): string {
    this.cache.set(tenantId, { value, expiresAt: Date.now() + this.ttlMs });
    return value;
  }
}
