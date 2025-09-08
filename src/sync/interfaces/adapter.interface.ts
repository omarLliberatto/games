import { Game, Producer, Provider } from '@prisma/client';

export type CanonicalGame = Omit<
  Game,
  'id' | 'exclusions' | 'playerSessions' | 'provider' | 'producer'
>;

export interface IGameProviderAdapter {
  getProvider(): Promise<Provider>;
  fetchAndTransformGames(): Promise<CanonicalGame[]>;
}
