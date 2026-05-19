import { Player } from "@common/types/player";

export interface IssueSoftswissFreespins {
  casino_id: string;
  issue_id: string;
  games: string[];
  freespins_quantity: number;
  bet_level: number;
  valid_until: Date | string;
  player: Player;
  payload?: string;
}
