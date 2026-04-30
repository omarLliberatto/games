import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class LaunchGameDto {
  @IsString()
  @IsNotEmpty()
  @ApiProperty()
  gameId: string;

  @IsString()
  @IsNotEmpty()
  @ApiProperty()
  playerId: string;

  @IsString()
  @IsNotEmpty()
  @IsOptional()
  @ApiPropertyOptional({ example: 'es' })
  locale?: string;
}

export class LaunchGameResponseDto {
  @ApiProperty() launch_url: string;
}
