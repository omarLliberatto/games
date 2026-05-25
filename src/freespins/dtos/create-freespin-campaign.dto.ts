import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsISO8601,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

import { FREESPIN_LIMITS } from '../freespins.constants';
import { AvailabilityScheduleDto } from '../../common/dtos/availability-schedule.dto';

export class FreespinEligibilityRuleDto {
  @IsString() ruleType: string;
  @IsString() operator: string;
  @IsArray() @IsString({ each: true }) comparisonValues: string[];
  @IsOptional() @IsString() currency?: string;
  @IsOptional() @IsBoolean() isLifetime?: boolean;
  @IsOptional() @IsInt() @Min(1) durationValue?: number;
  @IsOptional() @IsString() durationUnit?: string;
}

export class CreateFreespinCampaignDto {
  @ApiProperty({ description: 'Tenant UUID' })
  @IsUUID('4')
  tenantId: string;

  @ApiProperty()
  @IsString()
  name: string;

  // ── New single-game format ──────────────────────────────────────────────────
  @ApiPropertyOptional({ description: 'Single game UUID (preferred)' })
  @IsOptional()
  @IsUUID('4')
  gameId?: string;

  // ── Legacy multi-game format (kept for backward compatibility) ──────────────
  @ApiPropertyOptional({ description: 'Array of game UUIDs (legacy)' })
  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  games?: string[];

  // ── Multilingual names ──────────────────────────────────────────────────────
  @ApiPropertyOptional({
    description: 'Display names per locale { es, en, pt }',
  })
  @IsOptional()
  @IsObject()
  displayNames?: Record<string, string>;

  @ApiPropertyOptional({
    description: 'Descriptions per locale { es, en, pt }',
  })
  @IsOptional()
  @IsObject()
  descriptions?: Record<string, string>;

  // ── Legacy single-language fields ───────────────────────────────────────────
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  displayName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  // ── Trigger (stored for future use) ────────────────────────────────────────
  @ApiPropertyOptional({ example: 'MANUAL' })
  @IsOptional()
  @IsString()
  triggerType?: string;

  // ── Names mode: 'auto' (generated) | 'manual' (editor) ──────────────────────
  @ApiPropertyOptional({ example: 'manual' })
  @IsOptional()
  @IsString()
  namesMode?: string;

  // ── Eligibility rules (stored for future use) ───────────────────────────────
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
  @Max(FREESPIN_LIMITS.maxFreespinsQuantity)
  freespinsQuantity: number;

  @ApiPropertyOptional({ example: 1, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(FREESPIN_LIMITS.maxBetLevel)
  betLevel?: number;

  @ApiPropertyOptional({ example: 7, default: 7 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(FREESPIN_LIMITS.maxActivationDays)
  activationDays?: number;

  @ApiPropertyOptional({ example: 30, default: 30 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(FREESPIN_LIMITS.maxExpirationDays)
  expirationDays?: number;

  @ApiPropertyOptional({ example: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(FREESPIN_LIMITS.maxPrizeAmount)
  maxPrizeAmount?: number | null;

  @ApiPropertyOptional({ example: 1000 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(FREESPIN_LIMITS.maxCampaignClaims)
  maxClaims?: number | null;

  @ApiPropertyOptional({ example: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(FREESPIN_LIMITS.maxCampaignClaims)
  maxClaimsPerPlayer?: number | null;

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

  @ApiPropertyOptional({ type: AvailabilityScheduleDto })
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => AvailabilityScheduleDto)
  availabilitySchedule?: AvailabilityScheduleDto | null;
}
