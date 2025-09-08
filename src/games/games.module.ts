import { Module } from '@nestjs/common';
import { GamesService } from './games.service';
import { GamesRepository } from './games.repository';
import { GamesController } from './games.controller';

@Module({
  controllers: [GamesController],
  providers: [GamesService, GamesRepository],
})
export class GamesModule {}
