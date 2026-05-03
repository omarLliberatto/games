import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';

import { config } from './config';
import { EnvSchema } from './env-schema';

// Modules
import { DatabaseModule } from './database/database.module';
import { CommonModule } from './common/common.module';
import { GamesModule } from './games/games.module';
import { SyncModule } from './sync/sync.module';
import { AuthModule } from './auth/auth.module';
import { OrbitalPlayCommonSubmodule } from './submodules/sm-play-common/common.module';
import {
  LambdaAuthorizerGuard,
  PermissionsGuard,
} from './submodules/sm-play-common';
import { ErrorHandlingModule } from './submodules/error-handler/error-handling.module';

import { AppController } from './app.controller';
import { ScheduleModule } from '@nestjs/schedule';
import { WebhooksModule } from './webhooks/webhooks.module';
import { ProducersModule } from './producers/producers.module';
import { CasinoBetsReportModule } from './reports/casino-bets-report.module';
import { FreespinsModule } from './freespins/freespins.module';
import { TenantRestrictionsModule } from './tenant-restrictions/tenant-restrictions.module';
import { GeolocationModule } from './geolocation/geolocation.module';
import { GLIReportsModule } from './gli-reports/gli-reports.module';
import { AuditModule } from './audit/audit.module';
import { TrazabilidadModule } from './trazabilidad/trazabilidad.module';

@Module({
  imports: [
    ScheduleModule.forRoot(),
    ConfigModule.forRoot({
      envFilePath: '.env',
      isGlobal: true,
      load: [config],
      validationSchema: EnvSchema,
    }),
    AuthModule,
    DatabaseModule,
    CommonModule,
    OrbitalPlayCommonSubmodule,
    ErrorHandlingModule,
    GamesModule,
    SyncModule,
    WebhooksModule,
    ProducersModule,
    CasinoBetsReportModule,
    FreespinsModule,
    TenantRestrictionsModule,
    GeolocationModule,
    GLIReportsModule,
    AuditModule,
    TrazabilidadModule,
  ],
  controllers: [AppController],
  providers: [
    {
      provide: APP_GUARD,
      useClass: LambdaAuthorizerGuard,
    },
    {
      provide: APP_GUARD,
      useClass: PermissionsGuard,
    },
  ],
})
export class AppModule {}
