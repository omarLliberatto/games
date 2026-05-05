import { ApiProperty } from '@nestjs/swagger';

export class PlayerBalanceRequest {
  @ApiProperty() currency: string;
  @ApiProperty() game_id: string;
  @ApiProperty() player_id: string;
  @ApiProperty() session_id?: string;
  @ApiProperty() session_payload?: string;
  @ApiProperty() wallet_id: string;
}

export class PlayerBalanceResponse {
  @ApiProperty() balance: string;
}
