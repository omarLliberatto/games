import { HttpService } from '@nestjs/axios';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { firstValueFrom, timeout } from 'rxjs';

export type FingerprintEventType =
  | 'LOGIN'
  | 'REGISTRATION'
  | 'FIRST_DEPOSIT'
  | 'BONUS_CLAIM'
  | 'FREE_SPIN_ACTIVATION';

export type ReportFingerprintInput = {
  playerId: string;
  visitorId?: string;
  requestId?: string;
  ipAddress?: string;
  userAgent?: string;
  eventType: FingerprintEventType;
  metadata?: Record<string, unknown>;
};

@Injectable()
export class FingerprintReporterService {
  private readonly logger = new Logger(FingerprintReporterService.name);

  constructor(
    private readonly http: HttpService,
    private readonly configService: ConfigService,
  ) {}

  async report(input: ReportFingerprintInput): Promise<void> {
    const playersUrl = this.configService.get<string>('PLAYERS_SERVICE_URL');
    const internalSecret = this.configService.get<string>('INTERNAL_API_SECRET');
    if (!playersUrl || !internalSecret) {
      this.logger.warn('[FingerprintReporter] PLAYERS_SERVICE_URL / INTERNAL_API_SECRET no configurados');
      return;
    }

    try {
      await firstValueFrom(
        this.http
          .post(`${playersUrl.replace(/\/+$/, '')}/internal/device-fingerprints`, input, {
            headers: { 'x-internal-secret': internalSecret },
          })
          .pipe(timeout(3_000)),
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        `[FingerprintReporter] Falló report ${input.eventType} para player=${input.playerId}: ${message}`,
      );
    }
  }

  async lookupByPlayers(
    playerIds: string[],
  ): Promise<Map<string, { visitorIds: string[]; ipAddresses: string[] }>> {
    const playersUrl = this.configService.get<string>('PLAYERS_SERVICE_URL');
    const internalSecret = this.configService.get<string>('INTERNAL_API_SECRET');
    if (!playersUrl || !internalSecret || playerIds.length === 0) {
      return new Map();
    }
    try {
      const { data } = await firstValueFrom(
        this.http
          .post<{
            fingerprints: Array<{ playerId: string; visitorIds: string[]; ipAddresses: string[] }>;
          }>(
            `${playersUrl.replace(/\/+$/, '')}/internal/device-fingerprints/lookup-by-players`,
            { playerIds },
            { headers: { 'x-internal-secret': internalSecret } },
          )
          .pipe(timeout(5_000)),
      );
      return new Map(
        data.fingerprints.map((f) => [f.playerId, { visitorIds: f.visitorIds, ipAddresses: f.ipAddresses }]),
      );
    } catch (error) {
      this.logger.warn(`[FingerprintReporter] lookupByPlayers falló: ${(error as Error).message}`);
      return new Map();
    }
  }
}
