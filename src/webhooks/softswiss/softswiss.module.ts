import { Module } from '@nestjs/common';
import { SessionsBetsController } from './controllers/sessions-bets.controller';
import { SessionsBetsService } from './services/sessions-bets.service';
import { SessionsBetsRepository } from './repositories/sessions-bets.repository';

@Module({
  controllers: [SessionsBetsController],
  providers: [SessionsBetsService, SessionsBetsRepository],
})
export class SoftswissModule {}
