export interface RollbackBetRequest {
  game_id: string;
  currency: string;
  finished?: boolean;
  round_id: string;
  player_id: string;
  transactions: RollbackBetRequestTransaction[];
  session_id?: string;
  session_payload?: string;
}

export interface RollbackBetRequestTransaction {
  id: string;
  original_id: string; // Bet externalId
}

// Response

export interface RollbackBetResponse {
  balance: string;
  round_id_casino: string;
  transactions: RollbacBetResponseTransaction[];
}

export interface RollbacBetResponseTransaction {
  id: string;
  id_casino: string;
  processed_at: string;
}
