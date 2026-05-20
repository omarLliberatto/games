import { Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';
import { GamesService } from './games.service';
import { GamesRepository } from './games.repository';
import { GamesController } from './games.controller';
import { GeolocationModule } from 'src/geolocation/geolocation.module';
import { InternalGamesController } from './internal-games.controller';
import { AuditModule } from 'src/audit/audit.module';
import { DashboardInternalController } from './dashboard-internal.controller';
import { SessionsSweeperService } from './sessions-sweeper.service';
@Module({
  imports: [GeolocationModule, HttpModule, AuditModule],
  controllers: [GamesController, InternalGamesController, DashboardInternalController],
  providers: [GamesService, GamesRepository, SessionsSweeperService],
  exports: [GamesService, GamesRepository],
})
export class GamesModule {}
