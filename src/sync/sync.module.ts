import { Module } from '@nestjs/common';
import { SoftswissService } from './services/softswiss.service';
import { SoftswissAdapter } from './adapters/softswiss.adapter';

@Module({
  providers: [SoftswissService, SoftswissAdapter],
  exports: [SoftswissService, SoftswissAdapter],
})
export class SyncModule {}
