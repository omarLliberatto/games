import { Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';

import { SoftswissService } from './services/softswiss.service';
import { SoftswissController } from './softswiss.controller';
import { SignedHttpService } from './services/signed-http.service';
import { HooksController } from './hooks.controller';

@Module({
  imports: [HttpModule],
  controllers: [HooksController, SoftswissController],
  providers: [SoftswissService, SignedHttpService],
})
export class SoftswissModule {}
