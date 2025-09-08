import { Module } from '@nestjs/common';
import { SessionsBetsController } from './controllers/sessions-bets.controller';
import { SessionsBetsService } from './services/sessions-bets.service';
import { SessionsBetsRepository } from './repositories/sessions-bets.repository';

import { PromoController } from './controllers/promos.controller';
import { PromoService } from './services/promo.service';
import { PromoRepository } from './repositories/promo.repository';
import { GamesModule } from 'src/games/games.module';

@Module({
  imports: [GamesModule],
  controllers: [SessionsBetsController, PromoController],
  providers: [
    SessionsBetsService,
    SessionsBetsRepository,
    PromoService,
    PromoRepository,
  ],
})
export class SoftswissModule {}
