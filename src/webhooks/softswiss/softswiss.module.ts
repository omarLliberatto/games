import { Module } from '@nestjs/common';

import { SessionsBetsController } from './controllers/sessions-bets.controller';
import { SessionsBetsService } from './services/sessions-bets.service';
import { SessionsBetsRepository } from './repositories/sessions-bets.repository';

import { PromoController } from './controllers/promos.controller';
import { PromoService } from './services/promo.service';
import { PromoRepository } from './repositories/promo.repository';
import { GamesModule } from 'src/games/games.module';
import { LiveGamesController } from './controllers/live-games.controller';
import { LiveGamesGrpcService } from './services/live-games.service';
import { JwtModule } from '@nestjs/jwt';
import { ConfigModule, ConfigService } from '@nestjs/config';

import { FreespinsHooksController } from './controllers/freespins.controller';
import { FreespinsService } from './services/freespins.service';
import { RoundFinishedEventsService } from './services/round-finished-events.service';
import { RolloverEventsService } from './services/rollover-events.service';
import { AuditModule } from 'src/audit/audit.module';

@Module({
  imports: [
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: async (configService: ConfigService) => ({
        secret: configService.get<string>('SOFTSWISS_AUTH_TOKEN'),
      }),
    }),
    GamesModule,
    AuditModule,
  ],
  controllers: [
    SessionsBetsController,
    PromoController,
    LiveGamesController,
    FreespinsHooksController,
  ],
  providers: [
    SessionsBetsService,
    SessionsBetsRepository,
    LiveGamesGrpcService,
    PromoService,
    PromoRepository,
    FreespinsService,
    RoundFinishedEventsService,
    RolloverEventsService,
  ],
})
export class SoftswissModule {}
