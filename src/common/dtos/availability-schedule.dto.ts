import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayUnique, IsArray, IsInt, IsObject, IsOptional, Matches, Max, Min, ValidateNested } from 'class-validator';

export class AvailabilityTimeRangeDto {
  @ApiPropertyOptional({ description: 'Inicio del rango horario (HH:mm 24h).', example: '18:00' })
  @Matches(/^([0-1]\d|2[0-3]):[0-5]\d$/)
  start: string;

  @ApiPropertyOptional({ description: 'Fin del rango horario (HH:mm 24h). Si es menor que start, cruza medianoche.', example: '23:00' })
  @Matches(/^([0-1]\d|2[0-3]):[0-5]\d$/)
  end: string;
}

export class AvailabilityDateRangeDto {
  @ApiPropertyOptional({ description: 'Fecha desde (YYYY-MM-DD, TZ del tenant).', example: '2026-06-01' })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  start: string;

  @ApiPropertyOptional({ description: 'Fecha hasta (YYYY-MM-DD, TZ del tenant, inclusivo).', example: '2026-08-30' })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  end: string;
}

export class AvailabilityScheduleDto {
  @ApiPropertyOptional({
    description: 'Días de la semana habilitados (0=Domingo .. 6=Sábado). Vacío = todos.',
    example: [1, 3, 5],
  })
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsInt({ each: true })
  @Min(0, { each: true })
  @Max(6, { each: true })
  daysOfWeek?: number[];

  @ApiPropertyOptional({
    description: 'Fechas específicas habilitadas (YYYY-MM-DD, timezone del tenant). Vacío = sin restricción.',
    example: ['2026-12-25', '2026-12-31'],
  })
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

  @ApiPropertyOptional({ type: AvailabilityDateRangeDto })
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => AvailabilityDateRangeDto)
  dateRange?: AvailabilityDateRangeDto;
}
