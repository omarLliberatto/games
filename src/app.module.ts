import { MiddlewareConsumer, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';

import { config } from './config';
import { EnvSchema } from './env-schema';
import { JwtGuard } from './auth/guard/jwt-auth.guard';

// Modules
import { DatabaseModule } from './database/database.module';
import { AuthModule } from './auth/auth.module';
import { CommonModule } from './common/common.module';
import { UsersModule } from './users/users.module';
import { SoftswissModule } from './softswiss/softswiss.module';
import { SessionsBetsService } from './softswiss/services/sessions-bets.service';

@Module({
  imports: [
    ConfigModule.forRoot({
      envFilePath: '.env',
      isGlobal: true,
      load: [config],
      validationSchema: EnvSchema,
    }),
    DatabaseModule,
    AuthModule,
    CommonModule,
    UsersModule,
    SoftswissModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: JwtGuard,
    },
    SessionsBetsService,
  ],
})
export class AppModule {}
