import { ApiProperty } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';

export class GetProducersListDto {
  @ApiProperty({ required: false })
  @IsString()
  @IsOptional()
  search?: string;
}
