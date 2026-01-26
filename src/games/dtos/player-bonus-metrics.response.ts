import { ApiProperty } from '@nestjs/swagger';

export class PlayerBonusMetricsResponseDto {
  @ApiProperty({ description: 'Total wagered in the requested period.' })
  MIN_WAGERED_PERIOD: number;

  @ApiProperty({ description: 'Gross gaming revenue in the requested period.' })
  GGR_POSITIVE_PERIOD: number;
}
