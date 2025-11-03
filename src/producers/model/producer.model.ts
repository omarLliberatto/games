import { GameProducer as DbType } from '@prisma/client';
import { ApiProperty } from '@nestjs/swagger';
import { JsonValue } from '@prisma/client/runtime/library';

export class ProducerThumbnail {
  @ApiProperty() white: string;
  @ApiProperty() black: string;
  @ApiProperty() color: string;
}

export class ProducerThumbnails {
  @ApiProperty({ type: ProducerThumbnail }) small: ProducerThumbnail;
  @ApiProperty({ type: ProducerThumbnail }) default: ProducerThumbnail;
}

export class GameProducer implements DbType {
  @ApiProperty() id: string;
  @ApiProperty() name: string;
  @ApiProperty() aggregatorId: string;
  @ApiProperty() costCommission: number;
  @ApiProperty() active: boolean; 
  @ApiProperty({ type: ProducerThumbnails }) thumbnails: JsonValue;
}
