import { SKIP_PLAYER_BLOCKED_GUARD_KEY } from '@common/guards/player-blocked.guard';

import { InternalGamesController } from './internal-games.controller';

describe('InternalGamesController', () => {
  it('validates rollover metadata without running the player-blocked guard', () => {
    const handler = InternalGamesController.prototype.getRolloverMetadata;

    expect(Reflect.getMetadata(SKIP_PLAYER_BLOCKED_GUARD_KEY, handler)).toBe(
      true,
    );
  });

  it('returns missing rollover metadata from configured games and categories', async () => {
    const body = {
      gameIds: ['game-1', 'missing-game'],
      categories: ['Slots', 'invalid-category'],
    };
    const response = {
      games: [
        {
          id: 'game-1',
          externalId: 'external-1',
          codeName: 'slot-game',
          producerName: 'Provider',
          title: 'Slot Game',
          category: 'slots',
          theme: 'classic',
          live: false,
          active: true,
          thumbnails: {},
          producer: {
            id: 'producer-1',
            name: 'Provider',
            thumbnails: {},
          },
        },
      ],
      categories: [{ category: 'slots', exists: true }],
      missingGameIds: ['missing-game'],
      missingCategories: ['invalid-category'],
    };
    const gamesService = {
      getRolloverMetadata: jest.fn().mockResolvedValue(response),
    };
    const controller = new InternalGamesController(
      {} as any,
      gamesService as any,
    );

    await expect(controller.getRolloverMetadata(body)).resolves.toEqual(
      response,
    );

    expect(gamesService.getRolloverMetadata).toHaveBeenCalledWith(body);
  });
});
