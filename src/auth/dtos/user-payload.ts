import { ApiProperty } from '@nestjs/swagger';

export class PlayerPayload {
  @ApiProperty({ example: '550e8400-e29b-41d4-a716-446655440000' })
  id: string;

  @ApiProperty({ example: 'example@example.com' })
  username: string;

  @ApiProperty({ example: 'players name' })
  fullName: string;

  @ApiProperty({ example: 'ROLE' })
  role: string;
}
