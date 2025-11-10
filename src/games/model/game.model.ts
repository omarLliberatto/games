import { $Enums, Game as DbType } from '@prisma/client';
import { Decimal, JsonValue } from '@prisma/client/runtime/library';
import { ApiProperty } from '@nestjs/swagger';
import { GameProducer } from '../../producers/model/producer.model';
import { GameAggregator } from './provider.model';

export class GameThumbnail {
  @ApiProperty() square: string;
  @ApiProperty() vertical: string;
  @ApiProperty() background: string;
  @ApiProperty() horizontal: string;
}

export class Game implements DbType {
  @ApiProperty() id: string;
  @ApiProperty() title: string;
  @ApiProperty() codeName: string;
  @ApiProperty() externalId: string;
  @ApiProperty() producerName: string;
  @ApiProperty() category: $Enums.GameCategory;

  @ApiProperty() theme: string;
  @ApiProperty() devices: string[];
  @ApiProperty() aggregatorId: string;
  @ApiProperty() producerId: string;

  @ApiProperty() live: boolean;
  @ApiProperty() active: boolean;
  @ApiProperty() hasJackpot: boolean;
  @ApiProperty() hasFreespins: boolean;

  @ApiProperty({ required: false }) ways: number;
  @ApiProperty({ required: false }) lines: number;
  @ApiProperty({ required: false }) payout: Decimal;
  @ApiProperty({ required: false }) hitRate: string;
  @ApiProperty({ required: false }) volatilityRating: string;
  @ApiProperty({ required: false }) releasedAt: Date;
  @ApiProperty({ required: false }) recalledAt: Date;

  @ApiProperty({ type: GameAggregator }) provider: GameAggregator;
  @ApiProperty({ type: GameProducer }) producer: GameProducer;
  @ApiProperty({ type: GameThumbnail }) thumbnails: JsonValue;
}
