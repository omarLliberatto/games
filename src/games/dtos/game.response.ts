import { OmitType } from '@nestjs/swagger';
import { Game } from '../model/game.model';

export class GameListDto extends OmitType(Game, [
  'aggregatorId',
  'producerId',
  'devices',
  'releasedAt',
  'payout',
  'volatilityRating',
  'hitRate',
  'hasFreespins',
  'hasJackpot',
  'lines',
  'ways',
  'provider',
  'recalledAt',
]) {}
