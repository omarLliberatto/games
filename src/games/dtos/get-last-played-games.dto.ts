import { IsOptional, IsInt, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class GetLastPlayedGamesDto {
  @ApiPropertyOptional({
    description:
      'Limit the number of games to return. If not provided, returns all games (default: 20).',
    example: 10,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  limit?: number;
}
