import { Module } from '@nestjs/common';
import { GamesService } from './games.service';
import { GamesRepository } from './games.repository';
import { GamesController } from './games.controller';
import { GeolocationModule } from 'src/geolocation/geolocation.module';
import { GeolocationService } from 'src/geolocation/geolocation.service';
import { InternalGamesController } from './internal-games.controller';
@Module({
  imports: [GeolocationModule],
  controllers: [GamesController, InternalGamesController],
  providers: [GamesService, GamesRepository],
  exports: [GamesRepository],
})
export class GamesModule {}
