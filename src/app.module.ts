import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';

import { config } from './config';
import { EnvSchema } from './env-schema';

// Modules
import { DatabaseModule } from './database/database.module';
import { CommonModule } from './common/common.module';
import { GamesModule } from './games/games.module';
import { SyncModule } from './sync/sync.module';
import { AuthModule } from './auth/auth.module';

import { AppController } from './app.controller';
import { ScheduleModule } from '@nestjs/schedule';
import { WebhooksModule } from './webhooks/webhooks.module';
import { ProducersModule } from './producers/producers.module';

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
    GamesModule,
    SyncModule,
    WebhooksModule,
    ProducersModule,
  ],
  controllers: [AppController],
})
export class AppModule {}
