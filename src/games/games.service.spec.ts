import { ClientType } from '@prisma/client';
import { of } from 'rxjs';

import { GamesService } from './games.service';

describe('GamesService', () => {
  const originalGamesListUrl = process.env.GAMES_LIST_URL;

  const buildService = () => {
    const http = {
      post: jest
        .fn()
        .mockReturnValue(of({ data: { launch_url: 'launch-url' } })),
    };
    const playersService = {
      getById: jest.fn().mockResolvedValue({
        id: 'player-1',
        fullname: 'Test Player',
        nickname: 'test-player',
        date_of_birth: '1990-01-01T00:00:00.000Z',
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
        country: 'PY',
        currency: 'USD',
        verificationLevel: 'LEVEL_1',
      }),
      assertKycLevelApproved: jest.fn(),
    };
    const gamesRepository = {
      createSessionForPlayer: jest.fn().mockResolvedValue({
        id: 'session-1',
        game: { externalId: 'provider:game-1' },
      }),
      checkAccessInGames: jest.fn().mockResolvedValue({ hasAccess: true }),
    };
    const gameRestrictionsService = {
      getCasinoMinKycLevel: jest.fn().mockResolvedValue('LEVEL_0'),
      checkGameAccess: jest.fn().mockResolvedValue({ allowed: true }),
    };

    const service = new GamesService(
      http as any,
      playersService as any,
      gamesRepository as any,
      gameRestrictionsService as any,
      { softswiss: { CASINO_ID: 'casino-1' } } as any,
      {} as any,
      {} as any,
    );

    return { service, http };
  };

  const launchParams = {
    gameId: 'game-1',
    playerIp: '181.40.10.20',
    playerId: 'player-1',
    clientType: ClientType.desktop,
    restrictionDeviceType: 'desktop' as const,
    locale: 'es',
  };

  afterEach(() => {
    process.env.GAMES_LIST_URL = originalGamesListUrl;
    jest.clearAllMocks();
  });

  it('sends the resolved return url to SoftSwiss', async () => {
    const { service, http } = buildService();

    await service.getRealLauncher(
      {
        ...launchParams,
        returnUrl: 'https://casino.example/es/casino',
      },
      'tenant-1',
    );

    expect(http.post).toHaveBeenCalledWith(
      '/v2/casino_a8r.Launcher/Real',
      expect.objectContaining({
        urls: {
          return_url: 'https://casino.example/es/casino',
          deposit_url: 'https://casino.example/es/casino',
        },
      }),
    );
  });

  it('keeps GAMES_LIST_URL as fallback when no return url is provided', async () => {
    process.env.GAMES_LIST_URL = 'https://old.example/es/casino';
    const { service, http } = buildService();

    await service.getRealLauncher(launchParams, 'tenant-1');

    expect(http.post).toHaveBeenCalledWith(
      '/v2/casino_a8r.Launcher/Real',
      expect.objectContaining({
        urls: {
          return_url: 'https://old.example/es/casino',
          deposit_url: 'https://old.example/es/casino',
        },
      }),
    );
  });
});
