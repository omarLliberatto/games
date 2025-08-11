export interface BetWinRequest {
  currency: string;
  finished: boolean;
  game_id: string;
  player_id: string;
  round_id: string;
  session_payload: string;
  transactions: RequestTransaction[];
  wallet_id: string;
}

interface RequestTransaction {
  id: string;
  type: string;
  amount: string;
  bet_type: string;
  jackpot_details: Jackpotdetails;
}

interface Jackpotdetails {
  total_contribution: string;
  total_win: string;
}

// Response

export interface BetWinResponse {
  balance: string;
  round_id_casino: string;
  transactions: ResponseTransaction[];
}

interface ResponseTransaction {
  bonus_amount: string;
  id: string;
  id_casino: string;
  processed_at: string;
}
