import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';

import { config } from './config';
import { EnvSchema } from './env-schema';

// Modules
import { DatabaseModule } from './database/database.module';
import { CommonModule } from './common/common.module';
import { SoftswissModule } from './softswiss/softswiss.module';
import { GamesModule } from './games/games.module';
import { SyncModule } from './sync/sync.module';

import { AppController } from './app.controller';

@Module({
  imports: [
    ConfigModule.forRoot({
      envFilePath: '.env',
      isGlobal: true,
      load: [config],
      validationSchema: EnvSchema,
    }),
    DatabaseModule,
    CommonModule,
    // SoftswissModule,
    // GamesModule,
    SyncModule,
  ],
  controllers: [AppController],
})
export class AppModule {}
