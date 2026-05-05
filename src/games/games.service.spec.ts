import { ClientType } from '@prisma/client';
import { of, throwError } from 'rxjs';

import { GamesService } from './games.service';

describe('GamesService', () => {
  const http = {
    post: jest.fn(),
  };
  const playersService = {
    assertKycLevelOneApproved: jest.fn(),
    getById: jest.fn(),
  };
  const gamesRepository = {
    checkAccessInGames: jest.fn(),
    createSessionForPlayer: jest.fn(),
  };
  const gameRestrictionsService = {
    checkGameAccess: jest.fn(),
  };
  const env = {
    softswiss: {
      CASINO_ID: 'sample_casino',
      HOST: 'https://softswiss.test',
    },
  };

  let service: GamesService;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.GAMES_LIST_URL = 'https://casino.test/';

    playersService.getById.mockResolvedValue(buildPlayer());
    gameRestrictionsService.checkGameAccess.mockResolvedValue({ allowed: true });
    gamesRepository.checkAccessInGames.mockResolvedValue({ hasAccess: true });
    gamesRepository.createSessionForPlayer.mockResolvedValue(buildSession());
    http.post.mockReturnValue(
      of({ status: 200, data: { launch_url: 'https://launch.test/game' } }),
    );

    service = new GamesService(
      http as any,
      playersService as any,
      gamesRepository as any,
      gameRestrictionsService as any,
      env as any,
      {} as any,
      {} as any,
    );
  });

  it('sends the updated SoftSwiss launch payload with account and session_id', async () => {
    await service.getRealLauncher(
      {
        clientType: ClientType.desktop,
        gameId: 'game-1',
        locale: 'de',
        playerId: 'player-1',
        playerIp: '8.8.8.8',
        restrictionDeviceType: 'desktop',
      },
      'tenant-1',
    );

    expect(http.post).toHaveBeenCalledTimes(1);
    const [endpoint, payload] = http.post.mock.calls[0];

    expect(endpoint).toBe('/v2/casino_a8r.Launcher/Real');
    expect(payload).toEqual({
      casino_id: 'sample_casino',
      game: 'PlatinumLightning',
      locale: 'de',
      ip: '8.8.8.8',
      client_type: ClientType.desktop,
      urls: {
        return_url: 'https://casino.test/',
        deposit_url: 'https://casino.test/',
      },
      account: {
        id: 'player-1',
        firstname: 'John',
        lastname: 'Doe',
        nickname: 'John.Doe',
        date_of_birth: '1999-12-31T15:30:00.000Z',
        registered_at: '2020-12-31T15:30:00.000Z',
        country: 'DE',
        tags: [],
        currency: 'EUR',
      },
      jurisdiction: 'DE',
      session_id: 'session-1',
    });
    expect(payload).not.toHaveProperty('player');
    expect(payload).not.toHaveProperty('session_payload');
  });

  it('preserves the provider error message when SoftSwiss rejects launch', async () => {
    http.post.mockReturnValue(
      throwError(() => ({
        message: 'Request failed with status code 400',
        response: {
          status: 400,
          data: {
            code: 'invalid_argument',
            msg: 'Player is invalid.',
            meta: { api_message: 'Player is invalid.' },
          },
        },
      })),
    );

    await expect(
      service.getRealLauncher(
        {
          clientType: ClientType.desktop,
          gameId: 'game-1',
          playerId: 'player-1',
          playerIp: '8.8.8.8',
          restrictionDeviceType: 'desktop',
        },
        'tenant-1',
      ),
    ).rejects.toMatchObject({
      response: { message: 'Player is invalid.' },
    });
  });
});

function buildPlayer() {
  return {
    balance: '100.00',
    country: 'de',
    createdAt: new Date('2020-01-01T15:30:00.000Z'),
    currency: 'eur',
    date_of_birth: new Date('1999-12-31T15:30:00.000Z'),
    firstname: 'John',
    fullname: 'John Doe',
    id: 'player-1',
    lastname: 'Doe',
    nickname: 'John.Doe',
    registered_at: new Date('2020-12-31T15:30:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    username: 'john@example.com',
    verificationLevel: 'LEVEL_1',
  };
}

function buildSession() {
  return {
    game: {
      externalId: 'PlatinumLightning',
    },
    gameId: 'game-1',
    id: 'session-1',
    playerCountry: 'DE',
    playerId: 'player-1',
    playerIp: '8.8.8.8',
    tenantId: 'tenant-1',
  };
}
