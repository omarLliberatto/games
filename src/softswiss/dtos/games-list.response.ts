export enum GameCategory {
  SLOTS = 'slots',
  ROULETTE = 'roulette',
  CARD = 'card',
  CASUAL = 'casual',
  LOTTERY = 'lottery',
  POKER = 'poker',
  CRAPS = 'craps',
  VIDEO_POKER = 'video_poker',
}

export interface RestrictionDetails {
  black_list: string[];
  white_list: string[];
}

export interface Restrictions {
  [key: string]: RestrictionDetails;
}

export interface Game {
  id: string;
  id2: string;
  title: string;
  producer: string;
  provider: string;
  category: GameCategory;
  customised: boolean;
  devices: string[];
  feature_group: string;
  has_freespins: boolean;
  has_jackpot: boolean;
  restrictions: Restrictions;
  theme: string;
  accounting_group?: string;
  accumulating?: boolean;
  bonus_buy?: boolean;
  forbid_bonus_play?: boolean;
  hd?: boolean;
  hit_rate?: string;
  jackpot_type?: string;
  licences?: string[];
  lines?: string;
  live?: boolean;
  multiplier?: string;
  params?: Record<string, any>;
  payout?: string;
  recalled_at?: string;
  released_at?: string;
  volatility_rating?: string;
  ways?: string;
}

export interface Provider {
  name: string;
  games: Game[];
}

export interface GameListResponse {
  providers: Provider[];
}
