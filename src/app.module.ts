import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';

import { config } from './config';
import { EnvSchema } from './env-schema';

// Modules
import { DatabaseModule } from './database/database.module';
import { CommonModule } from './common/common.module';
import { SoftswissModule } from './softswiss/softswiss.module';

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
    SoftswissModule,
  ],
})
export class AppModule {}
