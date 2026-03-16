import { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import {
  PLAYER_ID_SOURCE_KEY,
  PlayerBlockedGuard,
  REQUIRE_KYC_LEVEL_ONE_CHECK_KEY,
  REQUIRE_PLAYER_BLOCKED_CHECK_KEY,
} from './player-blocked.guard';
import { PlayersService } from '../services/players.service';
import { TenantConfigService } from '../services/tenant-config.service';

describe('PlayerBlockedGuard', () => {
  let guard: PlayerBlockedGuard;

  const reflector = {
    getAllAndOverride: jest.fn(),
  } as unknown as Reflector;

  const playersService = {
    getPlayerData: jest.fn(),
  } as unknown as PlayersService;

  const tenantConfigService = {
    isIdentityVerificationRequiredBeforeBetting: jest.fn(),
  } as unknown as TenantConfigService;

  beforeEach(() => {
    jest.clearAllMocks();

    guard = new PlayerBlockedGuard(
      reflector,
      playersService,
      tenantConfigService,
    );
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
    (
      tenantConfigService.isIdentityVerificationRequiredBeforeBetting as jest.Mock
    ).mockResolvedValue(true);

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
    (
      tenantConfigService.isIdentityVerificationRequiredBeforeBetting as jest.Mock
    ).mockResolvedValue(true);

    await expect(guard.canActivate(buildContext())).resolves.toBe(true);
  });

  it('allows a player with LEVEL_0 when the tenant does not require KYC before betting', async () => {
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
    (
      tenantConfigService.isIdentityVerificationRequiredBeforeBetting as jest.Mock
    ).mockResolvedValue(false);

    await expect(guard.canActivate(buildContext())).resolves.toBe(true);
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
