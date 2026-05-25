import { ClientType, Prisma } from '@prisma/client';

import { GamesRepository } from './games.repository';

describe('GamesRepository', () => {
  const createRepository = (prismaOverrides: Record<string, unknown> = {}) => {
    const prisma = {
      featuredGame: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      game: {
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn(),
      },
      playerFavoriteGames: {
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn(),
        upsert: jest.fn(),
      },
      playerGameSession: {
        create: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
      },
      gameSessionTransaction: {
        aggregate: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
        create: jest.fn(),
      },
      freespin: {
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
      },
      $queryRaw: jest.fn(),
      $transaction: jest.fn((operations: Array<Promise<unknown>>) =>
        Promise.all(operations),
      ),
      ...prismaOverrides,
    } as any;

    const geolocation = {
      getCountryFromIp: jest.fn().mockReturnValue('PY'),
    };

    const playersService = {
      getPlayerData: jest.fn().mockResolvedValue({ status: 'ACTIVE' }),
      getResponsibleGamingEffectiveStatus: jest
        .fn()
        .mockResolvedValue({ active: false, statusType: 'ACTIVE' }),
    };
    const walletsService = {
      getBonusConversionsSummary: jest
        .fn()
        .mockResolvedValue({ data: [], totalAmount: 0 }),
      getWalletById: jest.fn(),
      getTransactionsByReferenceIds: jest.fn().mockResolvedValue([]),
    };

    const repository = new GamesRepository(
      prisma,
      {} as any,
      geolocation as any,
      {} as any,
      playersService as any,
      walletsService as any,
    );

    return { repository, prisma, playersService, geolocation, walletsService };
  };

  const mockMergedRestrictions = (
    repository: GamesRepository,
    overrides: Partial<{
      allGamesBlocked: boolean;
      restrictedGameIds: string[];
      restrictedProducerIds: string[];
    }>,
  ) =>
    jest.spyOn(repository as any, 'getMergedRestrictions').mockResolvedValue({
      allGamesBlocked: false,
      restrictedGameIds: [],
      restrictedProducerIds: [],
      ...overrides,
    });

  it('returns catalog games as blocked when the tenant has all games blocked', async () => {
    const { repository, prisma } = createRepository();
    prisma.game.findMany.mockResolvedValue([
      buildGame({ id: 'game-1', producerId: 'producer-1' }),
    ]);
    mockMergedRestrictions(repository, { allGamesBlocked: true });

    const result = await repository.findAll(
      {} as any,
      false,
      'mobile',
      'tenant-1',
    );

    expect(result.data).toEqual([
      expect.objectContaining({
        id: 'game-1',
        isBlocked: true,
        blockReason: 'ALL_GAMES_BLOCKED',
      }),
    ]);
    expect(result.data[0]).not.toHaveProperty('producerId');
  });

  it('marks a restricted game with GAME_RESTRICTED metadata', async () => {
    const { repository, prisma } = createRepository();
    prisma.game.findMany.mockResolvedValue([
      buildGame({ id: 'game-1', producerId: 'producer-1' }),
    ]);
    mockMergedRestrictions(repository, { restrictedGameIds: ['game-1'] });

    const result = await repository.findAll(
      {} as any,
      false,
      'desktop',
      'tenant-1',
    );

    expect(result.data[0]).toMatchObject({
      id: 'game-1',
      isBlocked: true,
      blockReason: 'GAME_RESTRICTED',
    });
  });

  it('marks a restricted producer with PRODUCER_RESTRICTED metadata', async () => {
    const { repository, prisma } = createRepository();
    prisma.game.findMany.mockResolvedValue([
      buildGame({ id: 'game-1', producerId: 'producer-1' }),
    ]);
    mockMergedRestrictions(repository, {
      restrictedProducerIds: ['producer-1'],
    });

    const result = await repository.findAll(
      {} as any,
      false,
      'desktop',
      'tenant-1',
    );

    expect(result.data[0]).toMatchObject({
      id: 'game-1',
      isBlocked: true,
      blockReason: 'PRODUCER_RESTRICTED',
    });
  });

  it('returns dashboard block 2 GGR and finished freespin amount', async () => {
    const { repository, prisma } = createRepository();
    prisma.gameSessionTransaction.aggregate.mockResolvedValue({
      _sum: {
        betAmount: 1000,
        winAmount: 700,
        betAmountCash: 1000,
        betAmountPromo: 0,
        winAmountCash: 700,
        winAmountPromo: 0,
      },
    });
    prisma.$queryRaw
      .mockResolvedValueOnce([{ amount: 50 }])
      .mockResolvedValueOnce([{ globalRounds: 25 }]);

    const result = await repository.getDashboardBlock2Source(
      '11111111-1111-1111-1111-111111111111',
      new Date('2026-05-01T00:00:00.000Z'),
      new Date('2026-05-01T23:59:59.999Z'),
    );

    expect(result).toMatchObject({
      totalBet: 1000,
      totalWin: 700,
      ggr: 300,
      ggrTotal: 300,
      ggrReal: 300,
      globalRounds: 25,
      freespinFinishedAmount: 50,
      rolloverConvertedAmount: 0,
      ngr: 250,
    });
  });

  it('merges finished freespins into player game history without creating game transactions', async () => {
    const { repository, prisma, walletsService } = createRepository();
    walletsService.getWalletById.mockResolvedValue({ type: 'REAL' });
    walletsService.getTransactionsByReferenceIds.mockResolvedValue([
      {
        referenceId: 'free-1',
        walletId: 'wallet-free-1',
        walletType: 'REAL',
        currency: 'PYG',
        balanceBefore: '5000',
        balanceAfter: '12500',
      },
    ]);
    const gameTransaction = {
      id: 'tx-1',
      roundId: 'round-1',
      externalId: 'external-tx-1',
      type: 'BET',
      status: 'OK',
      walletId: 'wallet-1',
      currency: 'PYG',
      betAmount: new Prisma.Decimal('5000'),
      winAmount: new Prisma.Decimal('0'),
      balanceBefore: new Prisma.Decimal('10000'),
      balanceAfter: new Prisma.Decimal('5000'),
      betAmountCash: new Prisma.Decimal('5000'),
      betAmountPromo: new Prisma.Decimal('0'),
      winAmountCash: new Prisma.Decimal('0'),
      winAmountPromo: new Prisma.Decimal('0'),
      isJackpot: false,
      jackpotAmount: new Prisma.Decimal('0'),
      sessionId: 'session-1',
      session: {
        playerId: 'player-1',
        game: {
          id: 'game-1',
          title: 'Slot Game',
          category: 'slots',
          producer: { name: 'Provider' },
        },
      },
      createdAt: new Date('2026-05-20T10:00:00.000Z'),
      updatedAt: new Date('2026-05-20T10:00:00.000Z'),
    };
    const freespin = {
      id: 'free-1',
      playerId: 'player-1',
      currency: 'PYG',
      finishedAmount: new Prisma.Decimal('7500'),
      payoutWalletType: 'REAL',
      finishedAt: new Date('2026-05-20T11:00:00.000Z'),
      games: [
        {
          game: {
            id: 'game-1',
            title: 'Slot Game',
            category: 'slots',
            producer: { name: 'Provider' },
          },
        },
      ],
    };

    prisma.gameSessionTransaction.findMany.mockResolvedValue([gameTransaction]);
    prisma.gameSessionTransaction.count.mockResolvedValue(1);
    prisma.freespin.findMany.mockResolvedValue([freespin]);
    prisma.freespin.count.mockResolvedValue(1);

    const result = await repository.getPlayerTransactions(
      'player-1',
      'tenant-1',
      { page: 1, limit: 10 } as any,
    );

    expect(prisma.gameSessionTransaction.create).not.toHaveBeenCalled();
    expect(result.total).toBe(2);
    expect(result.data).toEqual([
      expect.objectContaining({
        id: 'freespin:free-1',
        source: 'FREESPIN',
        type: 'WIN',
        winAmount: freespin.finishedAmount,
        betAmount: '0',
        balanceBefore: '5000',
        balanceAfter: '12500',
        walletId: 'wallet-free-1',
      }),
      expect.objectContaining({
        id: 'tx-1',
        source: 'GAME',
      }),
    ]);
  });

  it('excludes freespins from player game history when filtering only bets', async () => {
    const { repository, prisma } = createRepository();

    await repository.getPlayerTransactions('player-1', 'tenant-1', {
      page: 1,
      limit: 10,
      types: ['BET'],
    } as any);

    expect(prisma.freespin.findMany).not.toHaveBeenCalled();
    expect(prisma.freespin.count).not.toHaveBeenCalled();
  });

  it('excludes featured games without treating them as blocked', async () => {
    const { repository, prisma } = createRepository();
    prisma.featuredGame.findMany.mockResolvedValue([
      { gameId: 'featured-game' },
    ]);
    prisma.game.findMany.mockResolvedValue([
      buildGame({ id: 'game-1', producerId: 'producer-1' }),
    ]);
    mockMergedRestrictions(repository, {});

    const result = await repository.findAll(
      {} as any,
      true,
      'desktop',
      'tenant-1',
    );

    expect(prisma.game.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          AND: [{ id: { notIn: ['featured-game'] } }],
        }),
      }),
    );
    expect(result.data[0]).toMatchObject({
      id: 'game-1',
      isBlocked: false,
    });
    expect(result.data[0]).not.toHaveProperty('blockReason');
  });

  it('prioritizes responsible gaming metadata for catalog rendering', async () => {
    const { repository, prisma, playersService } = createRepository();
    prisma.game.findMany.mockResolvedValue([
      buildGame({ id: 'game-1', producerId: 'producer-1' }),
    ]);
    playersService.getResponsibleGamingEffectiveStatus.mockResolvedValue({
      active: true,
      restrictionType: 'TIMEOUT',
      restrictionEndsAt: '2026-05-01T00:00:00.000Z',
    });
    mockMergedRestrictions(repository, { allGamesBlocked: true });

    const result = await repository.findAll(
      {} as any,
      false,
      'mobile',
      'tenant-1',
      'player-1',
    );

    expect(result.data[0]).toMatchObject({
      isBlocked: true,
      blockReason: 'RESPONSIBLE_GAMING_RESTRICTED',
      restrictionType: 'TIMEOUT',
    });
  });

  it('keeps launch blocked when the game producer is restricted by merged restrictions', async () => {
    const { repository, prisma } = createRepository();
    prisma.game.findUnique.mockResolvedValue({
      id: 'game-1',
      producerId: 'producer-1',
    });
    mockMergedRestrictions(repository, {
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

  it('returns favorite games with blocked metadata instead of filtering them', async () => {
    const { repository, prisma } = createRepository();
    prisma.playerFavoriteGames.findMany.mockResolvedValue([
      {
        id: 'favorite-1',
        playerId: 'player-1',
        game: buildFavoriteGame({ id: 'game-1', producerId: 'producer-1' }),
      },
    ]);
    mockMergedRestrictions(repository, { restrictedGameIds: ['game-1'] });

    const result = await repository.getPlayerFavoritegames(
      'player-1',
      'mobile',
      'tenant-1',
    );

    expect(result).toEqual([
      expect.objectContaining({
        id: 'favorite-1',
        game: expect.objectContaining({
          id: 'game-1',
          isBlocked: true,
          blockReason: 'GAME_RESTRICTED',
        }),
      }),
    ]);
  });

  it('returns a single favorite game with blocked metadata instead of null', async () => {
    const { repository, prisma } = createRepository();
    prisma.playerFavoriteGames.findUnique.mockResolvedValue({
      id: 'favorite-1',
      playerId: 'player-1',
      game: buildFavoriteGame({ id: 'game-1', producerId: 'producer-1' }),
    });
    mockMergedRestrictions(repository, { allGamesBlocked: true });

    const result = await repository.getPlayerFavoritegame(
      'favorite-1',
      'tenant-1',
    );

    expect(result).toMatchObject({
      id: 'favorite-1',
      game: {
        id: 'game-1',
        isBlocked: true,
        blockReason: 'ALL_GAMES_BLOCKED',
      },
    });
  });

  it('adds favorite games idempotently by player and game', async () => {
    const { repository, prisma } = createRepository();
    const favorite = {
      id: 'favorite-1',
      playerId: 'player-1',
      gameId: 'game-1',
    };
    prisma.playerFavoriteGames.upsert.mockResolvedValue(favorite);

    const result = await repository.addPlayerFavoriteGame({
      playerId: 'player-1',
      gameId: 'game-1',
    });

    expect(result).toBe(favorite);
    expect(prisma.playerFavoriteGames.upsert).toHaveBeenCalledWith({
      where: {
        playerId_gameId: {
          playerId: 'player-1',
          gameId: 'game-1',
        },
      },
      update: {},
      create: {
        playerId: 'player-1',
        gameId: 'game-1',
      },
    });
  });

  it('returns featured games with blocked metadata instead of filtering them', async () => {
    const { repository, prisma } = createRepository();
    prisma.featuredGame.findMany.mockResolvedValue([
      {
        id: 'featured-1',
        game: buildFavoriteGame({ id: 'game-1', producerId: 'producer-1' }),
      },
    ]);
    mockMergedRestrictions(repository, {
      restrictedProducerIds: ['producer-1'],
    });

    const result = await repository.getFeaturedGames(
      'tenant-1',
      'desktop',
      'player-1',
    );

    expect(result).toEqual([
      expect.objectContaining({
        id: 'featured-1',
        game: expect.objectContaining({
          id: 'game-1',
          isBlocked: true,
          blockReason: 'PRODUCER_RESTRICTED',
        }),
      }),
    ]);
  });

  it('returns last played games with blocked metadata instead of filtering them', async () => {
    const { repository, prisma } = createRepository();
    prisma.playerGameSession.findMany.mockResolvedValue([
      {
        createdAt: new Date('2026-04-01T12:00:00.000Z'),
        game: {
          ...buildGame({ id: 'game-1', producerId: 'producer-1' }),
          active: true,
          devices: ['desktop'],
          producer: { name: 'Producer One' },
        },
      },
    ]);
    mockMergedRestrictions(repository, { restrictedGameIds: ['game-1'] });

    const result = await repository.getLastPlayedGames(
      'player-1',
      'tenant-1',
      {},
      'desktop',
    );

    expect(result).toEqual([
      expect.objectContaining({
        id: 'game-1',
        isBlocked: true,
        blockReason: 'GAME_RESTRICTED',
      }),
    ]);
  });

  it('creates player sessions by connecting the required game relation', async () => {
    const { repository, prisma, geolocation } = createRepository();
    prisma.game.findUnique.mockResolvedValue({ id: 'game-1' });
    prisma.playerGameSession.create.mockResolvedValue({ id: 'session-1' });

    await repository.createSessionForPlayer({
      gameId: 'game-1',
      playerIp: '181.40.10.20',
      playerId: 'player-1',
      clientType: ClientType.desktop,
      restrictionDeviceType: 'desktop',
      tenantId: 'tenant-1',
    });

    expect(geolocation.getCountryFromIp).toHaveBeenCalledWith('181.40.10.20');
    expect(prisma.playerGameSession.create).toHaveBeenCalledWith({
      data: {
        game: {
          connect: { id: 'game-1' },
        },
        playerIp: '181.40.10.20',
        clientType: 'desktop',
        restrictionDeviceType: 'desktop',
        playerId: 'player-1',
        tenantId: 'tenant-1',
        playerCountry: 'PY',
      },
      include: {
        game: true,
      },
    });
  });

  it('uses a non-null country fallback when geolocation cannot resolve the IP', async () => {
    const { repository, prisma, geolocation } = createRepository();
    prisma.game.findUnique.mockResolvedValue({ id: 'game-1' });
    prisma.playerGameSession.create.mockResolvedValue({ id: 'session-1' });
    geolocation.getCountryFromIp.mockReturnValue(null);

    await repository.createSessionForPlayer({
      gameId: 'game-1',
      playerIp: '10.1.11.253',
      playerId: 'player-1',
      clientType: ClientType.desktop,
      restrictionDeviceType: 'desktop',
      tenantId: 'tenant-1',
    });

    expect(prisma.playerGameSession.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          playerCountry: 'UNKNOWN',
        }),
      }),
    );
  });

  it('returns rollover metadata from configured games and categories', async () => {
    const { repository, prisma } = createRepository();
    prisma.game.findMany.mockResolvedValue([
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
    ]);

    await expect(
      repository.getRolloverMetadata({
        gameIds: [' game-1 ', 'missing-game', 'game-1'],
        categories: ['Slots', 'invalid-category', 'slots'],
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

function buildGame(overrides: Record<string, unknown>) {
  return {
    id: 'game-1',
    title: 'Lucky Seven',
    codeName: 'lucky-seven',
    externalId: 'external-game-1',
    category: 'slots',
    theme: 'classic',
    live: false,
    active: true,
    thumbnails: {},
    producer: { name: 'Producer One' },
    producerId: 'producer-1',
    ...overrides,
  };
}

function buildFavoriteGame(overrides: Record<string, unknown>) {
  return {
    id: 'game-1',
    title: 'Lucky Seven',
    producer: { name: 'Producer One' },
    producerId: 'producer-1',
    ...overrides,
  };
}
