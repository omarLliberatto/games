import { Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';

import { SoftswissService } from './services/softswiss.service';
import { SoftswissController } from './softswiss.controller';
import { SignedHttpService } from './services/signed-http.service';

@Module({
  imports: [HttpModule],
  controllers: [SoftswissController],
  providers: [SoftswissService, SignedHttpService],
})
export class SoftswissModule {}
