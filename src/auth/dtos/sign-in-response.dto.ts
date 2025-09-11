import { ApiProperty } from '@nestjs/swagger';
import { PlayerPayload } from './user-payload';

export class SignInResponseDto {
  @ApiProperty({ description: 'JWT Access Token' })
  accessToken: string;

  @ApiProperty({ type: PlayerPayload })
  user: PlayerPayload;
}
