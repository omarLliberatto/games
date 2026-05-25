import { SKIP_PLAYER_BLOCKED_GUARD_KEY } from '@common/guards/player-blocked.guard';

import { InternalGamesController } from './internal-games.controller';

const buildConfigService = (cutoff: string | undefined) =>
  ({
    get: jest.fn((key: string) =>
      key === 'GLI_CASH_PROMO_CUTOFF_DATE' ? cutoff : undefined,
    ),
  }) as any;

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
      buildConfigService(undefined),
    );

    await expect(controller.getRolloverMetadata(body)).resolves.toEqual(
      response,
    );

    expect(gamesService.getRolloverMetadata).toHaveBeenCalledWith(body);
  });

  it('caps GLI report to cutoff date and fetches rollover grouped once', async () => {
    const prisma = {
      gameSessionTransaction: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      $queryRaw: jest.fn().mockResolvedValue([]),
    };
    const gamesService = {
      getBonusConversionsPeriodCurrencySummary: jest.fn().mockResolvedValue([
        {
          date: '2026-05-24',
          currency: 'USD',
          amount: 80,
        },
      ]),
    };
    const controller = new InternalGamesController(
      prisma as any,
      gamesService as any,
      buildConfigService('2026-05-24T00:00:00.000Z'),
    );

    const result = await controller.getTotalGamingActivitySource(
      '11111111-1111-1111-1111-111111111111',
      '2026-05-01T00:00:00.000Z',
      '2026-05-25T00:00:00.000Z',
      'UTC',
      'day',
      'USD',
    );

    expect(result.dateFrom).toBe('2026-05-24T00:00:00.000Z');
    expect(result.period).toEqual({
      requested: {
        dateFrom: '2026-05-01T00:00:00.000Z',
        dateTo: '2026-05-25T00:00:00.000Z',
      },
      effective: {
        dateFrom: '2026-05-24T00:00:00.000Z',
        dateTo: '2026-05-25T00:00:00.000Z',
      },
      cashPromoCutoff: '2026-05-24T00:00:00.000Z',
    });
    expect(result.warnings).toEqual([
      expect.stringContaining('cash/promo data is only available from'),
    ]);
    expect(
      gamesService.getBonusConversionsPeriodCurrencySummary,
    ).toHaveBeenCalledTimes(1);
    expect(result.rows).toEqual([
      expect.objectContaining({
        date: '2026-05-24',
        currency: 'USD',
        totalRolloverConvertedAmount: 80,
        totalRealNgr: -80,
      }),
    ]);
  });

  it('returns empty warnings array when the requested range is entirely after the cutoff', async () => {
    const prisma = {
      gameSessionTransaction: { findMany: jest.fn().mockResolvedValue([]) },
      $queryRaw: jest.fn().mockResolvedValue([]),
    };
    const gamesService = {
      getBonusConversionsPeriodCurrencySummary: jest.fn().mockResolvedValue([]),
    };
    const controller = new InternalGamesController(
      prisma as any,
      gamesService as any,
      buildConfigService('2026-05-24T00:00:00.000Z'),
    );

    const result = await controller.getTotalGamingActivitySource(
      '11111111-1111-1111-1111-111111111111',
      '2026-06-01T00:00:00.000Z',
      '2026-06-15T00:00:00.000Z',
      'UTC',
      'day',
      'USD',
    );

    expect(result.warnings).toEqual([]);
    expect(result.period.effective.dateFrom).toBe('2026-06-01T00:00:00.000Z');
  });

  it('passes through the full requested range when the cutoff env var is missing (staging/dev)', async () => {
    const prisma = {
      gameSessionTransaction: { findMany: jest.fn().mockResolvedValue([]) },
      $queryRaw: jest.fn().mockResolvedValue([]),
    };
    const gamesService = {
      getBonusConversionsPeriodCurrencySummary: jest.fn().mockResolvedValue([]),
    };
    const controller = new InternalGamesController(
      prisma as any,
      gamesService as any,
      buildConfigService(undefined),
    );

    const result = await controller.getTotalGamingActivitySource(
      '11111111-1111-1111-1111-111111111111',
      '2026-05-01T00:00:00.000Z',
      '2026-05-25T00:00:00.000Z',
      'UTC',
      'day',
      'USD',
    );

    expect(result.dateFrom).toBe('2026-05-01T00:00:00.000Z');
    expect(result.period).toEqual({
      requested: {
        dateFrom: '2026-05-01T00:00:00.000Z',
        dateTo: '2026-05-25T00:00:00.000Z',
      },
      effective: {
        dateFrom: '2026-05-01T00:00:00.000Z',
        dateTo: '2026-05-25T00:00:00.000Z',
      },
      cashPromoCutoff: null,
    });
    expect(result.warnings).toEqual([]);
  });

  it('falls back to legacy total amounts when the cutoff env var is missing', async () => {
    const prisma = {
      gameSessionTransaction: {
        findMany: jest.fn().mockResolvedValue([
          {
            createdAt: new Date('2026-05-20T12:00:00.000Z'),
            currency: 'ARS',
            betAmount: 1000,
            betAmountCash: 0,
            betAmountPromo: 0,
            winAmount: 250,
            winAmountCash: 0,
            winAmountPromo: 0,
            type: 'BET',
            session: {
              playerId: 'player-1',
            },
          },
        ]),
      },
      $queryRaw: jest.fn().mockResolvedValue([]),
    };
    const gamesService = {
      getBonusConversionsPeriodCurrencySummary: jest.fn().mockResolvedValue([]),
    };
    const controller = new InternalGamesController(
      prisma as any,
      gamesService as any,
      buildConfigService(undefined),
    );

    const result = await controller.getTotalGamingActivitySource(
      '11111111-1111-1111-1111-111111111111',
      '2026-05-01T00:00:00.000Z',
      '2026-05-25T00:00:00.000Z',
      'UTC',
      'day',
      'ARS',
    );

    expect(result.rows).toEqual([
      expect.objectContaining({
        date: '2026-05-20',
        currency: 'ARS',
        totalRealBetAmount: 1000,
        totalRealWinAmount: 250,
        totalRealGgr: 750,
        totalRealNgr: 750,
      }),
    ]);
  });

  it('does not fall back to total amounts when the cutoff env var is configured', async () => {
    const prisma = {
      gameSessionTransaction: {
        findMany: jest.fn().mockResolvedValue([
          {
            createdAt: new Date('2026-05-24T12:00:00.000Z'),
            currency: 'ARS',
            betAmount: 1000,
            betAmountCash: 0,
            betAmountPromo: 0,
            winAmount: 250,
            winAmountCash: 0,
            winAmountPromo: 0,
            type: 'BET',
            session: {
              playerId: 'player-1',
            },
          },
        ]),
      },
      $queryRaw: jest.fn().mockResolvedValue([]),
    };
    const gamesService = {
      getBonusConversionsPeriodCurrencySummary: jest.fn().mockResolvedValue([]),
    };
    const controller = new InternalGamesController(
      prisma as any,
      gamesService as any,
      buildConfigService('2026-05-24T00:00:00.000Z'),
    );

    const result = await controller.getTotalGamingActivitySource(
      '11111111-1111-1111-1111-111111111111',
      '2026-05-24T00:00:00.000Z',
      '2026-05-25T00:00:00.000Z',
      'UTC',
      'day',
      'ARS',
    );

    expect(result.rows).toEqual([
      expect.objectContaining({
        date: '2026-05-24',
        currency: 'ARS',
        totalRealBetAmount: 0,
        totalRealWinAmount: 0,
        totalRealGgr: 0,
        totalRealNgr: 0,
      }),
    ]);
  });

  it('keeps the GLI report available when the optional freespins source fails', async () => {
    const prisma = {
      gameSessionTransaction: { findMany: jest.fn().mockResolvedValue([]) },
      $queryRaw: jest
        .fn()
        .mockRejectedValue(
          new Error('column payout_wallet_type does not exist'),
        ),
    };
    const gamesService = {
      getBonusConversionsPeriodCurrencySummary: jest.fn().mockResolvedValue([]),
    };
    const controller = new InternalGamesController(
      prisma as any,
      gamesService as any,
      buildConfigService(undefined),
    );

    const result = await controller.getTotalGamingActivitySource(
      '11111111-1111-1111-1111-111111111111',
      '2026-05-01T00:00:00.000Z',
      '2026-05-25T00:00:00.000Z',
      'UTC',
      'day',
      'USD',
    );

    expect(result.rows).toEqual([]);
  });

  it('keeps the GLI report available when the optional rollover source fails', async () => {
    const prisma = {
      gameSessionTransaction: {
        findMany: jest.fn().mockResolvedValue([
          {
            createdAt: new Date('2026-05-24T12:00:00.000Z'),
            currency: 'USD',
            betAmount: 100,
            betAmountCash: 100,
            betAmountPromo: 0,
            winAmount: 40,
            winAmountCash: 40,
            winAmountPromo: 0,
            type: 'BET',
            session: {
              playerId: 'player-1',
            },
          },
        ]),
      },
      $queryRaw: jest.fn().mockResolvedValue([]),
    };
    const gamesService = {
      getBonusConversionsPeriodCurrencySummary: jest
        .fn()
        .mockRejectedValue(new Error('wallet summary unavailable')),
    };
    const controller = new InternalGamesController(
      prisma as any,
      gamesService as any,
      buildConfigService(undefined),
    );

    const result = await controller.getTotalGamingActivitySource(
      '11111111-1111-1111-1111-111111111111',
      '2026-05-01T00:00:00.000Z',
      '2026-05-25T00:00:00.000Z',
      'UTC',
      'day',
      'USD',
    );

    expect(result.rows).toEqual([
      expect.objectContaining({
        date: '2026-05-24',
        currency: 'USD',
        totalRealBetAmount: 100,
        totalRealGgr: 60,
        totalRolloverConvertedAmount: 0,
        totalRealNgr: 60,
      }),
    ]);
  });
});
