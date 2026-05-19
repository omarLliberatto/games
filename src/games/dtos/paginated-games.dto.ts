import { PaginationQueryDto } from '@common/dtos/pagination.dto';
import { ApiProperty } from '@nestjs/swagger';
import { GameCategory } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
} from 'class-validator';

export class PaginatedGamesDto extends PaginationQueryDto {
  @IsOptional()
  @IsString()
  @ApiProperty({
    required: false,
    example: 'GAME_TITLE, GAME_THEME',
  })
  search: string;

  @IsOptional()
  @IsUUID()
  @ApiProperty({
    required: false,
    example: 'PRODUCER_ID',
  })
  producer: string;

  @IsOptional()
  @Transform(({ value }) => {
    if (typeof value === 'boolean') return value;
    if (typeof value === 'string') return value.toLowerCase() === 'true';
    return false;
  })
  @IsBoolean()
  @ApiProperty({
    required: false,
    example: true,
  })
  excludeFeatured: boolean;

  @IsOptional()
  @Transform(({ value }) => {
    if (typeof value === 'boolean') return value;
    if (typeof value === 'string') return value.toLowerCase() === 'true';
    return false;
  })
  @IsBoolean()
  @ApiProperty({
    required: false,
    example: true,
  })
  live: boolean;

  @IsOptional()
  @Transform(({ value }) => {
    if (typeof value === 'boolean') return value;
    if (typeof value === 'string') return value.toLowerCase() === 'true';
    return undefined;
  })
  @IsBoolean()
  @ApiProperty({
    required: false,
    example: true,
  })
  hasFreespins: boolean;

  @IsOptional()
  @Transform(({ value }) => (value === '' ? undefined : value))
  @IsEnum(GameCategory)
  @ApiProperty({
    required: false,
    example: 'slots',
  })
  category: GameCategory;
}
