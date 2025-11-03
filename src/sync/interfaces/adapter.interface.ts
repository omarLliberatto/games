import { Game, GameAggregator, } from '@prisma/client';

export type CanonicalGame = Omit<
  Game,
  'id' | 'exclusions' | 'playerSessions' | 'aggregator' | 'producer'
>;

export interface IGameAggregatorAdapter {
  aggregatorCode: string;
  getAggregator(): Promise<GameAggregator>;
  fetchAndTransformGames(): Promise<CanonicalGame[]>;
}
