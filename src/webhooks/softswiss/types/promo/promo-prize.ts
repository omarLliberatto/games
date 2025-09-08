export interface PromoPrizeRequest {
  id: string;
  provider: string;
  player_id: string;
  prize: string;
  event_id: string;
  event_type: string;
}

// Response

export interface PromoPrizeResponse {
  id: string;
  id_casino: string;
  processed_at: string;
}
