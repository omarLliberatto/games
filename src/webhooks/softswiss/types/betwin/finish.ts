export interface FinishRoundRequest {
  currency: string;
  round_id: string;
  player_id: string;
  session_id?: string;
  session_payload?: string;
}
