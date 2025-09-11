import { Producer as DbType } from '@prisma/client';
import { ApiProperty } from '@nestjs/swagger';

export class Producer implements DbType {
  @ApiProperty() id: string;
  @ApiProperty() name: string;
}
