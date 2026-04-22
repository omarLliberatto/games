import { GamesRepository } from './games.repository';

describe('GamesRepository', () => {
  const createRepository = (prismaOverrides: Record<string, unknown> = {}) => {
    const prisma = {
      game: {
        findUnique: jest.fn(),
      },
      ...prismaOverrides,
    } as any;

    const repository = new GamesRepository(
      prisma,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
    );

    return { repository, prisma };
  };

  it('returns an empty catalog when the tenant has all games blocked', async () => {
    const { repository } = createRepository();

    jest.spyOn(repository as any, 'getMergedRestrictions').mockResolvedValue({
      allGamesBlocked: true,
      restrictedGameIds: [],
      restrictedProducerIds: [],
    });

    const result = await repository.findAll(
      {} as any,
      false,
      'mobile',
      'tenant-1',
      'player-1',
    );

    expect(result).toEqual({
      data: [],
      nextCursor: null,
    });
  });

  it('blocks launch when the game producer is restricted by merged restrictions', async () => {
    const { repository, prisma } = createRepository();
    prisma.game.findUnique.mockResolvedValue({
      id: 'game-1',
      producerId: 'producer-1',
    });

    jest.spyOn(repository as any, 'getMergedRestrictions').mockResolvedValue({
      allGamesBlocked: false,
      restrictedGameIds: [],
      restrictedProducerIds: ['producer-1'],
    });

    const result = await repository.checkAccessInGames(
      'player-1',
      'game-1',
      'tenant-1',
      'mobile',
    );

    expect(result).toEqual({
      hasAccess: false,
      reason: 'Game producer is restricted for this tenant',
    });
  });
});
