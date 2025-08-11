import { ApiProperty } from '@nestjs/swagger';

export class Jackpotdetails {
  @ApiProperty() total_contribution: string;
  @ApiProperty() total_win: string;
}

export class RequestTransaction {
  @ApiProperty() id: string;
  @ApiProperty() type: string;
  @ApiProperty() amount: string;
  @ApiProperty() bet_type: string;
  @ApiProperty() jackpot_details: Jackpotdetails;
}

export class BetWinRequest {
  @ApiProperty() currency: string;
  @ApiProperty() finished: boolean;
  @ApiProperty() game_id: string;
  @ApiProperty() player_id: string;
  @ApiProperty() round_id: string;
  @ApiProperty() session_payload: string;
  @ApiProperty() transactions: RequestTransaction[];
  @ApiProperty() wallet_id: string;
}

// Response

export class ResponseTransaction {
  @ApiProperty() id: string;
  @ApiProperty() id_casino: string;
  @ApiProperty() processed_at: string;
  @ApiProperty() bonus_amount: string;
}

export class BetWinResponse {
  @ApiProperty() balance: string;
  @ApiProperty() round_id_casino: string;
  @ApiProperty() transactions: ResponseTransaction[];
}
