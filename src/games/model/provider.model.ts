import { Provider as DbType } from '@prisma/client';
import { ApiProperty } from '@nestjs/swagger';

export class Provider implements DbType {
  @ApiProperty() id: string;
  @ApiProperty() name: string;
  @ApiProperty() code: string;
}
