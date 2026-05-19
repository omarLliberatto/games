import { FreespinStatus } from '@prisma/client';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsString } from 'class-validator';

export class ListFreespinsDto {
  @ApiPropertyOptional({ enum: FreespinStatus })
  @IsOptional()
  @IsEnum(FreespinStatus)
  status?: FreespinStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  playerId?: string;
}
