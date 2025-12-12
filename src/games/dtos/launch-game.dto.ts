import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsUUID } from 'class-validator';

export class LaunchGameDto {
  @IsUUID()
  @IsNotEmpty()
  @ApiProperty()
  gameId: string;

  @IsUUID()
  @IsNotEmpty()
  @ApiProperty()
  playerId: string;
}

export class LaunchGameResponseDto {
  @ApiProperty() launch_url: string;
}
