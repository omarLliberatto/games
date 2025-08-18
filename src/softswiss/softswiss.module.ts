import { Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';

import { SoftswissService } from './services/softswiss.service';
import { SoftswissController } from './softswiss.controller';
import { SignedHttpService } from './services/signed-http.service';
import { SessionsBetsController } from './controllers/sessions-bets.controller';
import { SessionsBetsRepository } from './repositories/sessions-bets.repository';
import { SessionsBetsService } from './services/sessions-bets.service';

@Module({
  imports: [HttpModule],
  controllers: [SessionsBetsController, SoftswissController],
  providers: [
    SoftswissService,
    SignedHttpService,

    SessionsBetsService,
    SessionsBetsRepository,
  ],
})
export class SoftswissModule {}
