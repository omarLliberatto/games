import { Module } from '@nestjs/common';
import { SoftswissService } from './services/softswiss.service';
import { SoftswissAdapter } from './adapters/softswiss.adapter';
import { SyncService } from './sync.service';

@Module({
  providers: [SoftswissService, SoftswissAdapter, SyncService],
  exports: [SoftswissService, SoftswissAdapter],
})
export class SyncModule {}
