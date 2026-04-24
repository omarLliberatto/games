import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsArray, IsOptional, IsString, IsUUID } from 'class-validator';

export class RolloverMetadataRequestDto {
  @ApiPropertyOptional({
    type: [String],
    description:
      'IDs internos de juegos a validar para contribución de rollover.',
  })
  @IsOptional()
  @IsArray()
  @IsUUID('all', { each: true })
  gameIds?: string[];

  @ApiPropertyOptional({
    type: [String],
    description:
      'Categorías de juegos a validar para contribución de rollover.',
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  categories?: string[];
}
