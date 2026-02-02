import { Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';
import { GamesService } from './games.service';
import { GamesRepository } from './games.repository';
import { GamesController } from './games.controller';
import { GeolocationModule } from 'src/geolocation/geolocation.module';
import { InternalGamesController } from './internal-games.controller';
import { PlayerResolverService } from './lib/player-resolver.service';
@Module({
  imports: [GeolocationModule, HttpModule],
  controllers: [GamesController, InternalGamesController],
  providers: [GamesService, GamesRepository, PlayerResolverService],
  exports: [GamesRepository],
})
export class GamesModule {}
