import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayUnique, IsArray, IsInt, IsObject, IsOptional, Matches, Max, Min, ValidateNested } from 'class-validator';

export class AvailabilityTimeRangeDto {
  @ApiPropertyOptional({ example: '18:00' })
  @Matches(/^([0-1]\d|2[0-3]):[0-5]\d$/)
  start: string;

  @ApiPropertyOptional({ example: '23:00' })
  @Matches(/^([0-1]\d|2[0-3]):[0-5]\d$/)
  end: string;
}

export class AvailabilityScheduleDto {
  @ApiPropertyOptional({ description: '0=Domingo .. 6=Sábado', example: [1, 3, 5] })
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsInt({ each: true })
  @Min(0, { each: true })
  @Max(6, { each: true })
  daysOfWeek?: number[];

  @ApiPropertyOptional({ description: 'YYYY-MM-DD en TZ del tenant', example: ['2026-12-25'] })
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { each: true })
  specificDates?: string[];

  @ApiPropertyOptional({ type: AvailabilityTimeRangeDto })
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => AvailabilityTimeRangeDto)
  timeRange?: AvailabilityTimeRangeDto;
}
