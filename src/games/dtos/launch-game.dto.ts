import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, IsUUID } from 'class-validator';

export class LaunchGameDto {
  @IsString()
  @IsNotEmpty()
  @ApiProperty()
  gameId: string;

  @IsString()
  @IsNotEmpty()
  @ApiProperty()
  playerId: string;
}

export class LaunchGameResponseDto {
  @ApiProperty() launch_url: string;
}
