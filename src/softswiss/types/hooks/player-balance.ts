export interface PlayerBalanceRequest {
  currency: string;
  game_id: string;
  player_id: string;
  session_payload: string;
  wallet_id: string;
}

export interface PlayerBalanceResponse {
  balance: string;
}
