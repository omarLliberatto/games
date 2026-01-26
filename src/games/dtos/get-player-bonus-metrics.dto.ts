import { Type } from 'class-transformer';
import { IsInt, Min } from 'class-validator';

export class GetPlayerBonusMetricsDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  periodDays = 1;
}
