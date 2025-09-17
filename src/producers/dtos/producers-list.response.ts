import { ApiProperty } from '@nestjs/swagger';
import { Producer } from '../model/producer.model';

class GameCount {
  @ApiProperty() games: number;
}

export class ProducersListResponse extends Producer {
  @ApiProperty({ type: GameCount }) _count: GameCount;
}
