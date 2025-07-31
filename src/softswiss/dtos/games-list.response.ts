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

/**
 * @interface RestrictionDetails
 * Defines the blacklist and whitelist for a territory.
 */
export interface RestrictionDetails {
  /**
   * List of blacklisted territories.
   */
  black_list: string[];

  /**
   * List of whitelisted territories.
   */
  white_list: string[];
}

/**
 * @interface Restrictions
 * An indexable type for game territory restrictions.
 */
export interface Restrictions {
  [key: string]: RestrictionDetails;
}

/**
 * @interface Game
 * Defines the detailed structure of a single game object.
 */
export interface Game {
  /**
   * The unique identifier of the game.
   * @type {string}
   * @required
   */
  id: string;

  /**
   * Game's identifier used in provider-aggregator communication.
   * @type {string}
   * @required
   */
  id2: string;

  /**
   * The title of the game.
   * @type {string}
   * @required
   */
  title: string;

  /**
   * The actual game producer.
   * @type {string}
   * @required
   */
  producer: string;

  /**
   * The provider of the game.
   * @type {string}
   * @required
   */
  provider: string;

  /**
   * Game's category.
   * @type {GameCategory}
   * @required
   */
  category: GameCategory;

  /**
   * Shows whether the game is custom-made.
   * @type {boolean}
   * @required
   */
  customised: boolean;

  /**
   * Devices on which the game can be launched.
   * @type {string[]}
   * @required
   */
  devices: string[];

  /**
   * Assigns a group for games with different financial conditions.
   * @type {string}
   * @required
   */
  feature_group: string;

  /**
   * Marks if the game supports the freespins bonus feature.
   * @type {boolean}
   * @required
   */
  has_freespins: boolean;

  /**
   * Marks if the game supports the jackpot feature.
   * @type {boolean}
   * @required
   */
  has_jackpot: boolean;

  /**
   * Marks the territories where the game is restricted.
   * @type {Restrictions}
   * @required
   */
  restrictions: Restrictions;

  /**
   * The theme of the game.
   * @type {string}
   * @required
   */
  theme: string;

  /**
   * The accounting group of the game.
   * @type {string}
   * @optional
   */
  accounting_group?: string;

  /**
   * Marks games with accumulating bonuses.
   * @type {boolean}
   * @optional
   */
  accumulating?: boolean;

  /**
   * Marks games with purchasable bonuses.
   * @type {boolean}
   * @optional
   */
  bonus_buy?: boolean;

  /**
   * If true, the game is forbidden to be played with bonus money.
   * @type {boolean}
   * @optional
   */
  forbid_bonus_play?: boolean;

  /**
   * Marks if the game is in HD format.
   * @type {boolean}
   * @optional
   */
  hd?: boolean;

  /**
   * Frequency of wins per 100 bets. For slots only.
   * @type {string}
   * @pattern ^\d{1,18}(\.\d{1,12})?$
   * @optional
   */
  hit_rate?: string;

  /**
   * The type of jackpot.
   * @type {string}
   * @optional
   */
  jackpot_type?: string;

  /**
   * The game's licenses.
   * @type {string[]}
   * @optional
   */
  licences?: string[];

  /**
   * Number of paylines. Represented as a string.
   * @type {string}
   * @optional
   */
  lines?: string;

  /**
   * Marks if this is a live game.
   * @type {boolean}
   * @optional
   */
  live?: boolean;

  /**
   * The maximum bet multiplier.
   * @type {string}
   * @pattern ^\d{1,18}(\.\d{1,12})?$
   * @optional
   */
  multiplier?: string;

  /**
   * Custom parameters for the game.
   * @type {Record<string, any>}
   * @optional
   */
  params?: Record<string, any>;

  /**
   * Game's RTP (Return to Player).
   * @type {string}
   * @pattern ^\d{1,18}(\.\d{1,12})?$
   * @optional
   */
  payout?: string;

  /**
   * Recall date. Game cannot be launched after this date. (ISO 8601)
   * @type {string}
   * @optional
   */
  recalled_at?: string;

  /**
   * Release date. Game cannot be launched before this date. (ISO 8601)
   * @type {string}
   * @optional
   */
  released_at?: string;

  /**
   * The volatility rating of the game.
   * @type {string}
   * @optional
   */
  volatility_rating?: string;

  /**
   * Number of winning combinations. For slots only. Represented as a string.
   * @type {string}
   * @optional
   */
  ways?: string;
}

/**
 * @interface Provider
 * Defines the structure of a game provider, including its name and game list.
 */
export interface Provider {
  /**
   * The name of the provider.
   * @type {string}
   * @required
   */
  name: string;

  /**
   * The list of games from this provider.
   * @type {Game[]}
   * @required
   */
  games: Game[];
}

/**
 * @interface GameListResponse
 */
export interface GameListResponse {
  /**
   * The list of game providers.
   * @type {Provider[]}
   * @required
   */
  providers: Provider[];
}
