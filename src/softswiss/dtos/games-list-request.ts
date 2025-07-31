import { ISO_1366_Countries } from '@common/enums/ISO-3166.enum';

export interface GetGamesRequestConfig {
  casino_id: string;
  filter: GameFilter;
}

interface GameFilter {
  /**
   * A list of fee groups to filter by. Must contain at least one item.
   * @example ["provider1_feegroup1", "provider3_feegroup2"]
   */
  fee_groups: string[];

  /**
   * If true, the response will include games recalled in the last 90 days.
   * If false or omitted, only active games are returned.
   * @default false
   */
  include_recalled?: boolean;

  /**
   * A list of required licenses to filter games.
   * Values must be in ISO 3166-1 alpha-2 format.
   * Affects the 'restrictions' field in the response.
   * @example ["DZ", "BY"]
   */
  licences: ISO_1366_Countries[];

  /**
   * A list of game producers to filter by. Must contain at least one item.
   * @example ["producer1", "producer2", "producer3"]
   */
  producers: string[];

  /**
   * A list of game providers to filter by. Must contain at least one item.
   * @example ["provider1", "provider2"]
   */
  providers: string[];
}
