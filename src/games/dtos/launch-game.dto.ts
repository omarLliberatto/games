import { ApiProperty } from '@nestjs/swagger';

export class LaunchGameDto {
  @ApiProperty() gameId: string;
}

export class LaunchGameResponseDto {
  @ApiProperty() launch_url: string;
}
