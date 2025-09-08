import { Module } from '@nestjs/common';
import { SoftswissModule } from './softswiss/softswiss.module';

@Module({
  imports: [SoftswissModule]
})
export class WebhooksModule {}
