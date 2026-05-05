import { ApiProperty } from '@nestjs/swagger';
import { SessionTransactionType } from '@prisma/client';

export class Jackpotdetails {
  @ApiProperty() total_contribution: string;
  @ApiProperty() total_win: string;
}

export class RequestTransaction {
  @ApiProperty() id: string;
  @ApiProperty() type: string;
  @ApiProperty() amount: string;
  @ApiProperty() bet_type: SessionTransactionType;
  @ApiProperty() jackpot_details: Jackpotdetails;
}

export class BetWinRequest {
  @ApiProperty() game_id: string;
  @ApiProperty() currency: string;
  @ApiProperty() round_id: string;
  @ApiProperty() player_id: string;
  @ApiProperty() finished?: boolean;
  @ApiProperty() transactions: RequestTransaction[];
  @ApiProperty() session_id?: string;
  @ApiProperty() session_payload?: string;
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
