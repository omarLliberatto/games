export interface PromoWinRequest {
  provider: string;
  player_id: string;
  currency: string;
  amount: string;
  id: string;
  event_id: string;
  event_type: string;
  details: Details;
}

interface Details {
  wager: string;
}
