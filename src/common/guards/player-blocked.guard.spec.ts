import { ExecutionContext } from '@nestjs/common';

import { PlayersService } from '../services/players.service';
import {
  PLAYER_ID_SOURCE_KEY,
  PlayerBlockedGuard,
  REQUIRE_PLAYER_BLOCKED_CHECK_KEY,
  SKIP_PLAYER_BLOCKED_GUARD_KEY,
} from './player-blocked.guard';

describe('PlayerBlockedGuard', () => {
  it('forwards the bearer token to PlayersService when checking player status', async () => {
    const reflector: any = {
      getAllAndOverride: jest.fn((key: string) => {
        if (key === SKIP_PLAYER_BLOCKED_GUARD_KEY) return undefined;
        if (key === REQUIRE_PLAYER_BLOCKED_CHECK_KEY) return undefined;
        if (key === PLAYER_ID_SOURCE_KEY) return 'header';
        if (key === 'isPublic') return false;
        return undefined;
      }),
    };

    const playersService: any = {
      getPlayerData: jest.fn().mockResolvedValue({ status: 'ACTIVE' }),
    };

    const guard = new PlayerBlockedGuard(
      reflector,
      playersService as PlayersService,
    );

    await expect(
      guard.canActivate(
        buildContext({
          headers: {
            authorization: 'Bearer token-123',
          },
        }),
      ),
    ).resolves.toBe(true);

    expect(playersService.getPlayerData).toHaveBeenCalledWith(
      'player-123',
      'token-123',
    );
  });
});

function buildContext(request: {
  headers?: Record<string, string>;
  body?: Record<string, unknown>;
}) {
  return {
    getClass: jest.fn(),
    getHandler: jest.fn(),
    switchToHttp: () => ({
      getRequest: () => ({
        body: request.body ?? {},
        headers: request.headers ?? {},
      }),
    }),
  } as unknown as ExecutionContext;
}

jest.mock('jsonwebtoken', () => ({
  decode: jest.fn().mockReturnValue({ sub: 'player-123' }),
}));
