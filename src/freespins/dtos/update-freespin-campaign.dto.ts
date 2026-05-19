import { ApiPropertyOptional } from '@nestjs/swagger';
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
import { FreespinEligibilityRuleDto } from './create-freespin-campaign.dto';

export class UpdateFreespinCampaignDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  name?: string;

  @ApiPropertyOptional({ description: 'Multilingual display names { es, en, pt }' })
  @IsOptional()
  @IsObject()
  displayNames?: Record<string, string>;

  @ApiPropertyOptional({ description: 'Multilingual descriptions { es, en, pt }' })
  @IsOptional()
  @IsObject()
  descriptions?: Record<string, string>;

  @ApiPropertyOptional({ description: 'Single game ID for this promotion' })
  @IsOptional()
  @IsUUID('4')
  gameId?: string;

  @ApiPropertyOptional({ enum: FreespinTriggerType })
  @IsOptional()
  @IsEnum(FreespinTriggerType)
  triggerType?: FreespinTriggerType;

  @ApiPropertyOptional({ type: [FreespinEligibilityRuleDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => FreespinEligibilityRuleDto)
  eligibilityRules?: FreespinEligibilityRuleDto[];

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  freespinsQuantity?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  betLevel?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  activationDays?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  expirationDays?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsISO8601()
  validFrom?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsISO8601()
  validTo?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
