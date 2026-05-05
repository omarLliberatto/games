import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Min,
  ValidateIf,
} from 'class-validator';

export enum TimeUnit {
  DAYS = 'DAYS',
  WEEKS = 'WEEKS',
  MONTHS = 'MONTHS',
  YEARS = 'YEARS',
}

export class BonusMetricsQueryDto {
  @IsOptional()
  @IsString()
  tenantId?: string;

  @IsOptional()
  @IsBoolean()
  @ApiPropertyOptional({
    description:
      'When true, uses full historical period and ignores durationValue/durationUnit.',
    example: false,
  })
  isLifetime?: boolean;

  @ValidateIf((dto) => dto.isLifetime !== true)
  @IsInt()
  @Min(1)
  @ApiPropertyOptional({
    description:
      'Duration amount used with durationUnit when isLifetime is false.',
    example: 7,
    minimum: 1,
  })
  durationValue?: number;

  @ValidateIf((dto) => dto.isLifetime !== true)
  @IsEnum(TimeUnit)
  @ApiPropertyOptional({
    description: 'Duration unit used with durationValue when isLifetime is false.',
    enum: TimeUnit,
    example: TimeUnit.DAYS,
  })
  durationUnit?: TimeUnit;

  @IsString()
  @IsNotEmpty()
  @ApiProperty({
    description: 'Currency for the player wallet.',
    example: 'USD',
  })
  currency!: string;
}
