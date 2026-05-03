import { Global, Module } from '@nestjs/common';

import { ApiKeyGuard } from './guards/api-key.guard';
import { JwtGuard } from './guards/jwt-auth.guard';

@Global()
@Module({
  providers: [ApiKeyGuard, JwtGuard],
  exports: [ApiKeyGuard, JwtGuard],
})
export class AuthModule {}
