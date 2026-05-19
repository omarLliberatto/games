import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsISO8601,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Min,
  ValidateNested,
} from 'class-validator';
import { FreespinTriggerType } from '@prisma/client';

export class FreespinEligibilityRuleDto {
  @IsString()
  ruleType: string;

  @IsString()
  operator: string;

  @IsArray()
  @IsString({ each: true })
  comparisonValues: string[];

  @IsOptional()
  @IsString()
  currency?: string;

  @IsOptional()
  @IsBoolean()
  isLifetime?: boolean;

  @IsOptional()
  @IsInt()
  @Min(1)
  durationValue?: number;

  @IsOptional()
  @IsString()
  durationUnit?: string;
}

export class CreateFreespinCampaignDto {
  @ApiProperty()
  @IsString()
  name: string;

  @ApiPropertyOptional({ description: 'Multilingual display names { es, en, pt }' })
  @IsOptional()
  @IsObject()
  displayNames?: Record<string, string>;

  @ApiPropertyOptional({ description: 'Multilingual descriptions { es, en, pt }' })
  @IsOptional()
  @IsObject()
  descriptions?: Record<string, string>;

  @ApiProperty({ description: 'Single game ID for this promotion' })
  @IsUUID('4')
  gameId: string;

  @ApiPropertyOptional({ enum: FreespinTriggerType, default: FreespinTriggerType.MANUAL })
  @IsOptional()
  @IsEnum(FreespinTriggerType)
  triggerType?: FreespinTriggerType;

  @ApiPropertyOptional({ type: [FreespinEligibilityRuleDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => FreespinEligibilityRuleDto)
  eligibilityRules?: FreespinEligibilityRuleDto[];

  @ApiProperty({ example: 10 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  freespinsQuantity: number;

  @ApiPropertyOptional({ example: 1, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  betLevel?: number;

  @ApiPropertyOptional({ example: 7, default: 7 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  activationDays?: number;

  @ApiPropertyOptional({ example: 30, default: 30 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  expirationDays?: number;

  @ApiProperty()
  @IsISO8601()
  validFrom: string;

  @ApiProperty()
  @IsISO8601()
  validTo: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
