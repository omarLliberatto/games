import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import {
  PLAYER_ID_SOURCE_KEY,
  PlayerBlockedGuard,
  REQUIRE_KYC_LEVEL_ONE_CHECK_KEY,
  REQUIRE_PLAYER_BLOCKED_CHECK_KEY,
} from './player-blocked.guard';
import { PlayersService } from '../services/players.service';

describe('PlayerBlockedGuard', () => {
  let guard: PlayerBlockedGuard;

  const reflector = {
    getAllAndOverride: jest.fn(),
  } as unknown as Reflector;

  const playersService = {
    getPlayerData: jest.fn(),
    assertKycLevelOneApproved: jest.fn(),
  } as unknown as PlayersService;

  beforeEach(() => {
    jest.clearAllMocks();

    (playersService.assertKycLevelOneApproved as jest.Mock).mockImplementation(
      (verificationLevel: string) => {
        if (verificationLevel === 'LEVEL_0') {
          throw new ForbiddenException(
            'KYC Level 1 approval is required before betting',
          );
        }
      },
    );

    guard = new PlayerBlockedGuard(reflector, playersService);
  });

  it('blocks a player with LEVEL_0 when KYC Level 1 is required', async () => {
    mockReflector(reflector, {
      playerIdSource: 'body',
      requireKycLevelOneCheck: true,
      requirePlayerBlockedCheck: true,
    });
    (playersService.getPlayerData as jest.Mock).mockResolvedValue(
      buildPlayerData({
        tenantId: 'tenant-1',
        verificationLevel: 'LEVEL_0',
      }),
    );
    await expect(guard.canActivate(buildContext())).rejects.toThrow(
      'KYC Level 1 approval is required before betting',
    );
  });

  it('allows a player with LEVEL_1 when KYC Level 1 is required', async () => {
    mockReflector(reflector, {
      playerIdSource: 'body',
      requireKycLevelOneCheck: true,
      requirePlayerBlockedCheck: true,
    });
    (playersService.getPlayerData as jest.Mock).mockResolvedValue(
      buildPlayerData({
        tenantId: 'tenant-1',
        verificationLevel: 'LEVEL_1',
      }),
    );
    await expect(guard.canActivate(buildContext())).resolves.toBe(true);
  });

  it('delegates the KYC validation when the endpoint requires it', async () => {
    mockReflector(reflector, {
      playerIdSource: 'body',
      requireKycLevelOneCheck: true,
      requirePlayerBlockedCheck: true,
    });
    (playersService.getPlayerData as jest.Mock).mockResolvedValue(
      buildPlayerData({
        tenantId: 'tenant-1',
        verificationLevel: 'LEVEL_1',
      }),
    );

    await expect(guard.canActivate(buildContext())).resolves.toBe(true);
    expect(playersService.assertKycLevelOneApproved).toHaveBeenCalledWith(
      'LEVEL_1',
    );
  });

  it('blocks self-excluded players with the responsible gaming error contract', async () => {
    mockReflector(reflector, {
      playerIdSource: 'body',
      requireKycLevelOneCheck: false,
      requirePlayerBlockedCheck: true,
    });
    (playersService.getPlayerData as jest.Mock).mockResolvedValue(
      buildPlayerData({
        exclusion_end_date: null,
        status: 'SELF_EXCLUDED',
      }),
    );

    await expect(guard.canActivate(buildContext())).rejects.toMatchObject({
      response: {
        isRaw: true,
        body: {
          code: 'RESPONSIBLE_GAMING_RESTRICTED',
          message: 'Cuenta restringida por Autoexclusión o Periodo de Descanso',
          restrictionEndsAt: null,
          restrictionType: 'SELF_EXCLUDED',
        },
      },
    });
  });

  it('blocks timed-out players using the canonical TIMEOUT restriction type', async () => {
    mockReflector(reflector, {
      playerIdSource: 'body',
      requireKycLevelOneCheck: false,
      requirePlayerBlockedCheck: true,
    });
    (playersService.getPlayerData as jest.Mock).mockResolvedValue(
      buildPlayerData({
        exclusion_end_date: '2026-05-01T00:00:00.000Z',
        status: 'TIMED_OUT',
      }),
    );

    await expect(guard.canActivate(buildContext())).rejects.toMatchObject({
      response: {
        isRaw: true,
        body: {
          code: 'RESPONSIBLE_GAMING_RESTRICTED',
          restrictionEndsAt: '2026-05-01T00:00:00.000Z',
          restrictionType: 'TIMEOUT',
        },
      },
    });
  });
});

function buildContext(): ExecutionContext {
  return {
    getClass: jest.fn(),
    getHandler: jest.fn(),
    switchToHttp: () => ({
      getRequest: () => ({
        body: {
          player_id: 'player-1',
        },
        headers: {},
      }),
    }),
  } as unknown as ExecutionContext;
}

function buildPlayerData(overrides: Record<string, unknown>) {
  return {
    id: 'player-1',
    status: 'ACTIVE',
    tenantId: 'tenant-1',
    verificationLevel: 'LEVEL_1',
    ...overrides,
  };
}

function mockReflector(
  reflector: Reflector,
  {
    playerIdSource,
    requireKycLevelOneCheck,
    requirePlayerBlockedCheck,
  }: {
    playerIdSource: 'body' | 'header';
    requireKycLevelOneCheck: boolean;
    requirePlayerBlockedCheck: boolean;
  },
) {
  (reflector.getAllAndOverride as jest.Mock).mockImplementation((key) => {
    switch (key) {
      case PLAYER_ID_SOURCE_KEY:
        return playerIdSource;
      case REQUIRE_KYC_LEVEL_ONE_CHECK_KEY:
        return requireKycLevelOneCheck;
      case REQUIRE_PLAYER_BLOCKED_CHECK_KEY:
        return requirePlayerBlockedCheck;
      default:
        return undefined;
    }
  });
}
