import { ApiProperty, OmitType } from '@nestjs/swagger';
import { Game } from '../model/game.model';

export enum GameBlockReason {
  RESPONSIBLE_GAMING_RESTRICTED = 'RESPONSIBLE_GAMING_RESTRICTED',
  ALL_GAMES_BLOCKED = 'ALL_GAMES_BLOCKED',
  GAME_RESTRICTED = 'GAME_RESTRICTED',
  PRODUCER_RESTRICTED = 'PRODUCER_RESTRICTED',
}

export enum GameRestrictionType {
  SELF_EXCLUDED = 'SELF_EXCLUDED',
  TIMEOUT = 'TIMEOUT',
}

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
]) {
  @ApiProperty({ default: false })
  isBlocked: boolean;

  @ApiProperty({ enum: GameBlockReason, required: false })
  blockReason?: GameBlockReason;

  @ApiProperty({ enum: GameRestrictionType, required: false })
  restrictionType?: GameRestrictionType;
}
