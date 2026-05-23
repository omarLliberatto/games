import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
} from 'class-validator';
import { addDays } from 'date-fns';

import { FREESPIN_LIMITS } from '../freespins.constants';

export class IssueFreespinsDto {
  @ApiProperty({
    example: ['c110c60e-3786-489b-b52f-8333aaf7771a'],
  })
  @IsArray()
  @IsUUID('4', { each: true })
  games: string[];

  @ApiProperty({
    example: 10,
  })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(FREESPIN_LIMITS.maxFreespinsQuantity)
  freespinsQuantity: number;

  @ApiPropertyOptional({
    example: 1,
    default: 1,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(FREESPIN_LIMITS.maxBetLevel)
  betLevel?: number;

  @ApiProperty({
    example: addDays(new Date(), 1).toISOString(),
  })
  @IsISO8601()
  validUntil: string;

  @ApiProperty({
    example: '41fa89c8-ef88-4c2e-b4c3-d2b531539ef5',
  })
  @IsString()
  playerId: string;
}
