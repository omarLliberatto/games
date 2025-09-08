import { Module } from '@nestjs/common';
import { SoftswissService } from './services/softswiss.service';

@Module({
  providers: [SoftswissService],
  exports: [SoftswissService],
})
export class SyncModule {}
