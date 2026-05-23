import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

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

  const auditService = {
    logSignificantEvent: jest.fn(),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    service = new FreespinsService(
      walletsService,
      playersService,
      prisma,
      auditService as never,
    );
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
        description: 'Mini carga por free spins ganadas (issue-1)',
        source: 'Free Spins',
        category: 'CASINO',
      },
    );
    expect(prisma.freespin.update).toHaveBeenCalledWith({
      where: { id: 'issue-1' },
      data: expect.objectContaining({
        status: 'FINISHED',
        finishedAmount: expect.anything(),
        currency: 'USD',
      }),
    });
    expect(auditService.logSignificantEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        tableName: 'freespin_win_credits',
        recordId: 'issue-1',
        newData: expect.objectContaining({
          playerId: 'player-1',
          tenantId: 'tenant-1',
          freespinId: 'issue-1',
          gameId: 'provider:game-1',
          amountOriginal: '25.000000000000',
          amountCredited: '25.000000000000',
          lockedWithdraw: true,
        }),
      }),
    );
  });

  it('caps freespin win amount when campaign max prize is lower', async () => {
    (prisma.freespin.findUnique as jest.Mock).mockResolvedValue(
      buildFreespin('ISSUED', '10.000000000000'),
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
      balance: '110.000000000000',
      id: 'wallet-tx-1',
    });
    (walletsService.extractBalance as jest.Mock).mockReturnValue(
      '110.000000000000',
    );

    await expect(
      service.handleFreespinFinish({
        issue_id: 'issue-1',
        amount: '25.000000000000',
        currency: 'USD',
      }),
    ).resolves.toEqual({ balance: '110.000000000000' });

    expect(walletsService.transactionSimulate).toHaveBeenCalledWith(
      'tenant-1',
      expect.objectContaining({
        amount: '10',
        lockWithdraw: true,
      }),
    );
    const updatePayload = (prisma.freespin.update as jest.Mock).mock
      .calls[0][0];
    expect(updatePayload.data.finishedAmount.toString()).toBe('10');
    expect(auditService.logSignificantEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        newData: expect.objectContaining({
          amountOriginal: '25.000000000000',
          amountCredited: '10',
          lockedWithdraw: true,
        }),
      }),
    );
  });

  it('resolves wallet currency when SoftSwiss finish omits currency', async () => {
    (prisma.freespin.findUnique as jest.Mock).mockResolvedValue(
      buildFreespin('ISSUED'),
    );
    (playersService.getPlayerData as jest.Mock).mockResolvedValue({
      tenantId: 'tenant-1',
    });
    (walletsService.getBalance as jest.Mock).mockResolvedValue({
      balance: '100000.000000000000',
      currency: 'PYG',
      walletId: 'real-wallet-1',
      walletType: 'REAL',
    });
    (walletsService.getMainBalance as jest.Mock).mockResolvedValue({
      balance: '100000.000000000000',
      currency: 'PYG',
      walletId: 'real-wallet-1',
      walletType: 'REAL',
    });
    (prisma.freespin.update as jest.Mock).mockResolvedValue(undefined);
    (walletsService.transactionSimulate as jest.Mock).mockResolvedValue({
      balance: '101400.000000000000',
      id: 'wallet-tx-1',
    });
    (walletsService.extractBalance as jest.Mock).mockReturnValue(
      '101400.000000000000',
    );

    await expect(
      service.handleFreespinFinish({
        issue_id: 'issue-1',
        amount: '1400',
      }),
    ).resolves.toEqual({ balance: '101400.000000000000' });

    expect(walletsService.getMainBalance).toHaveBeenCalledWith(
      'player-1',
      'PYG',
      'tenant-1',
    );
    expect(prisma.freespin.update).toHaveBeenCalledWith({
      where: { id: 'issue-1' },
      data: expect.objectContaining({
        status: 'FINISHED',
        currency: 'PYG',
      }),
    });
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
    expect(auditService.logSignificantEvent).not.toHaveBeenCalled();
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

function buildFreespin(
  status: 'ISSUED' | 'FINISHED',
  maxPrizeAmount: string | null = null,
) {
  return {
    id: 'issue-1',
    playerId: 'player-1',
    status,
    campaign: {
      maxPrizeAmount: maxPrizeAmount
        ? new Prisma.Decimal(maxPrizeAmount)
        : null,
    },
    games: [
      {
        game: {
          externalId: 'provider:game-1',
        },
      },
    ],
  };
}
