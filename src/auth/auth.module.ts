// [Contenido para games-ms/src/auth/auth.module.ts]

import { Global, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { ConfigModule, ConfigService } from '@nestjs/config';

import { AuthService } from './services/auth.service';
import { AuthController } from './controllers/auth.controller';

// Strategies
import { LocalStrategy } from './strategy/local.strategy';
import { JwtStrategy } from './strategy/jwt.strategy';
import { ApiKeyGuard } from './guards/api-key.guard'; // <-- AÑADIDO

@Global()
@Module({
  imports: [
    PassportModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: async (configService: ConfigService) => ({
        secret: configService.get<string>('JWT_SECRET'),
        signOptions: {
          expiresIn: parseInt(
            configService.get<string>('JWT_EXPIRES_IN'),
            10,
          ),
        },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [
    JwtStrategy,
    LocalStrategy,
    ConfigService,
    AuthService,
    ApiKeyGuard, // <-- AÑADIDO
  ],
  exports: [AuthService, ApiKeyGuard], // <-- AÑADIDO ApiKeyGuard
})
export class AuthModule {}