import { Module } from '@nestjs/common';
import { GamesService } from './games.service';
import { GamesRepository } from './games.repository';
import { GamesController } from './games.controller';
import { GeolocationModule } from 'src/geolocation/geolocation.module';

@Module({
  imports: [GeolocationModule],
  controllers: [GamesController],
  providers: [GamesService, GamesRepository],
  exports: [GamesRepository],
})
export class GamesModule {}
