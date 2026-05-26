import { Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';
import { ConfigModule } from '@nestjs/config';
import { FreespinsService } from './freespins.service';
import { FreespinsController } from './freespins.controller';

import { SoftswissFreespinsAdapter } from './adapters/softswiss-freespins.adapter';
import { GamesModule } from 'src/games/games.module';
import { FingerprintReporterService } from './fingerprint-reporter.service';

@Module({
  imports: [GamesModule, HttpModule, ConfigModule],
  providers: [FreespinsService, SoftswissFreespinsAdapter, FingerprintReporterService],
  controllers: [FreespinsController]
})
export class FreespinsModule {}
