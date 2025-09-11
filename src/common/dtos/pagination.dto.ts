import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
} from 'class-validator';

export class PaginationQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(100)
  @ApiProperty({
    required: false,
    default: 20,
    description: 'Number of items to return per page',
  })
  limit?: number;

  @IsOptional()
  @IsString()
  @IsUUID()
  @ApiProperty({
    required: false,
    description: 'The cursor to start the next page from',
  })
  cursor?: string;
}
