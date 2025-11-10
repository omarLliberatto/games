import { ApiProperty } from '@nestjs/swagger';
import { GameProducer } from '../model/producer.model';

class GameCount {
  @ApiProperty() games: number;
}

export class ProducersListResponse extends GameProducer {
  @ApiProperty({ type: GameCount }) _count: GameCount;
}
