import { BadRequestException } from '@nestjs/common';

import { WalletsInternalService } from '@common/services/wallets-internal.service';
import { PlayersService } from '@common/services/players.service';
import { PrismaService } from '@db/prisma/prisma.service';

import { FreespinsService } from './freespins.service';

describe('SoftSwiss FreespinsService', () => {
  let service: FreespinsService;

  const walletsService = {
    getBalance: jest.fn(),
    getMainBalance: jest.fn(),
    extractBalance: jest.fn(),
    transactionSimulate: jest.fn(),
  } as unknown as WalletsInternalService;

  const playersService = {
    getPlayerData: jest.fn(),
  } as unknown as PlayersService;

  const prisma = {
    freespin: {
      findUnique: jest.fn(),
      update: jest.fn(),
    },
  } as unknown as PrismaService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new FreespinsService(walletsService, playersService, prisma);
  });

  it('credits the freespin win with the linked game external id', async () => {
    (prisma.freespin.findUnique as jest.Mock).mockResolvedValue(
      buildFreespin('ISSUED'),
    );
    (playersService.getPlayerData as jest.Mock).mockResolvedValue({
      tenantId: 'tenant-1',
    });
    (walletsService.getMainBalance as jest.Mock).mockResolvedValue({
      balance: '100.000000000000',
      currency: 'USD',
      walletId: 'real-wallet-1',
      walletType: 'REAL',
    });
    (prisma.freespin.update as jest.Mock).mockResolvedValue(undefined);
    (walletsService.transactionSimulate as jest.Mock).mockResolvedValue({
      balance: '125.000000000000',
      id: 'wallet-tx-1',
    });
    (walletsService.extractBalance as jest.Mock).mockReturnValue(
      '125.000000000000',
    );

    await expect(
      service.handleFreespinFinish({
        issue_id: 'issue-1',
        amount: '25.000000000000',
        currency: 'USD',
      }),
    ).resolves.toEqual({ balance: '125.000000000000' });

    expect(walletsService.transactionSimulate).toHaveBeenCalledWith(
      'tenant-1',
      {
        playerId: 'player-1',
        amount: '25.000000000000',
        type: 'WIN',
        referenceId: 'issue-1',
        gameId: 'provider:game-1',
        walletId: 'real-wallet-1',
        lockWithdraw: true,
      },
    );
  });

  it('returns current balance without crediting duplicated finish', async () => {
    (prisma.freespin.findUnique as jest.Mock).mockResolvedValue(
      buildFreespin('FINISHED'),
    );
    (playersService.getPlayerData as jest.Mock).mockResolvedValue({
      tenantId: 'tenant-1',
    });
    (walletsService.getMainBalance as jest.Mock).mockResolvedValue({
      balance: '100.000000000000',
      currency: 'USD',
      walletId: 'real-wallet-1',
      walletType: 'REAL',
    });
    (walletsService.extractBalance as jest.Mock).mockReturnValue(
      '100.000000000000',
    );

    await expect(
      service.handleFreespinFinish({
        issue_id: 'issue-1',
        amount: '25.000000000000',
        currency: 'USD',
      }),
    ).resolves.toEqual({ balance: '100.000000000000' });

    expect(walletsService.transactionSimulate).not.toHaveBeenCalled();
  });

  it('returns SoftSwiss-compatible error when issue does not exist', async () => {
    (prisma.freespin.findUnique as jest.Mock).mockResolvedValue(null);

    await expect(
      service.handleFreespinFinish({
        issue_id: 'missing-issue',
        amount: '25.000000000000',
        currency: 'USD',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(walletsService.transactionSimulate).not.toHaveBeenCalled();
  });
});

function buildFreespin(status: 'ISSUED' | 'FINISHED') {
  return {
    id: 'issue-1',
    playerId: 'player-1',
    status,
    games: [
      {
        game: {
          externalId: 'provider:game-1',
        },
      },
    ],
  };
}
