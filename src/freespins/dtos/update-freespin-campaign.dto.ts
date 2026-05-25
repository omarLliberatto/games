import { ApiPropertyOptional } from '@nestjs/swagger';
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
import { FreespinEligibilityRuleDto } from './create-freespin-campaign.dto';
import { FREESPIN_LIMITS } from '../freespins.constants';
import { AvailabilityScheduleDto } from '../../common/dtos/availability-schedule.dto';

export class UpdateFreespinCampaignDto {
  @ApiPropertyOptional() @IsOptional() @IsUUID('4') tenantId?: string;

  @ApiPropertyOptional() @IsOptional() @IsString() name?: string;

  @ApiPropertyOptional() @IsOptional() @IsUUID('4') gameId?: string;
  @ApiPropertyOptional()
  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  games?: string[];

  @ApiPropertyOptional() @IsOptional() @IsObject() displayNames?: Record<
    string,
    string
  >;
  @ApiPropertyOptional() @IsOptional() @IsObject() descriptions?: Record<
    string,
    string
  >;
  @ApiPropertyOptional() @IsOptional() @IsString() displayName?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() description?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() triggerType?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() namesMode?: string;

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
  @Max(FREESPIN_LIMITS.maxFreespinsQuantity)
  freespinsQuantity?: number;
  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(FREESPIN_LIMITS.maxBetLevel)
  betLevel?: number;
  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(FREESPIN_LIMITS.maxActivationDays)
  activationDays?: number;
  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(FREESPIN_LIMITS.maxExpirationDays)
  expirationDays?: number;
  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(FREESPIN_LIMITS.maxPrizeAmount)
  maxPrizeAmount?: number | null;
  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(FREESPIN_LIMITS.maxCampaignClaims)
  maxClaims?: number | null;
  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(FREESPIN_LIMITS.maxCampaignClaims)
  maxClaimsPerPlayer?: number | null;
  @ApiPropertyOptional() @IsOptional() @IsISO8601() validFrom?: string;
  @ApiPropertyOptional() @IsOptional() @IsISO8601() validTo?: string;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isActive?: boolean;

  @ApiPropertyOptional({ type: AvailabilityScheduleDto, nullable: true })
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => AvailabilityScheduleDto)
  availabilitySchedule?: AvailabilityScheduleDto | null;
}
