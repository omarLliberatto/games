import { GUARDS_METADATA } from '@nestjs/common/constants';

import { ApiKeyGuard } from 'src/auth/guards/api-key.guard';
import { JwtGuard } from 'src/auth/guards/jwt-auth.guard';
import { SKIP_PLAYER_BLOCKED_GUARD_KEY } from '@common/guards/player-blocked.guard';

import { InternalGamesController } from './internal-games.controller';

describe('InternalGamesController', () => {
  it('validates rollover metadata without running the player-blocked guard', () => {
    const handler = InternalGamesController.prototype.getRolloverMetadata;

    expect(Reflect.getMetadata(SKIP_PLAYER_BLOCKED_GUARD_KEY, handler)).toBe(
      true,
    );
    expect(Reflect.getMetadata(GUARDS_METADATA, handler)).toEqual([
      JwtGuard,
      ApiKeyGuard,
    ]);
  });

  it('returns missing rollover metadata from configured games and categories', async () => {
    const prisma = {
      game: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'game-1',
            title: 'Slot Game',
            category: 'slots',
            active: true,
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
          title: 'Slot Game',
          category: 'slots',
          active: true,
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
        title: true,
        category: true,
        active: true,
      },
    });
  });
});
