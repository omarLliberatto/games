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
    const prisma = {
      game: {
        findMany: jest.fn().mockResolvedValue([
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
        ]),
      },
    };
    const controller = new InternalGamesController(prisma as any, {} as any);

    await expect(
      controller.getRolloverMetadata({
        gameIds: ['game-1', 'missing-game'],
        categories: ['Slots', 'invalid-category'],
      }),
    ).resolves.toEqual({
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
    });

    expect(prisma.game.findMany).toHaveBeenCalledWith({
      where: {
        id: { in: ['game-1', 'missing-game'] },
        active: true,
      },
      select: {
        id: true,
        externalId: true,
        codeName: true,
        producerName: true,
        title: true,
        category: true,
        theme: true,
        live: true,
        active: true,
        thumbnails: true,
        producer: {
          select: {
            id: true,
            name: true,
            thumbnails: true,
          },
        },
      },
    });
  });
});
