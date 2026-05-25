import { BadRequestException } from '@nestjs/common';

import { PlayersService } from '@common/services/players.service';
import { PrismaService } from '@db/prisma/prisma.service';
import { GamesService } from 'src/games/games.service';

import { SoftswissFreespinsAdapter } from './adapters/softswiss-freespins.adapter';
import { FreespinsService } from './freespins.service';

describe('FreespinsService', () => {
  let service: FreespinsService;

  const softswissAdapter = {
    issue: jest.fn(),
    cancel: jest.fn(),
  } as unknown as SoftswissFreespinsAdapter;

  const prisma = {
    game: {
      findMany: jest.fn(),
    },
    freespin: {
      create: jest.fn(),
      update: jest.fn(),
      findUnique: jest.fn(),
      findFirst: jest.fn(),
    },
    freespinCampaign: {
      findMany: jest.fn(),
    },
  } as unknown as PrismaService;

  const playersService = {
    getById: jest.fn(),
  } as unknown as PlayersService;

  const gamesService = {
    assertPlayerCanLaunchGames: jest.fn(),
    findById: jest.fn(),
  } as unknown as GamesService;

  beforeEach(() => {
    jest.clearAllMocks();
    (gamesService.assertPlayerCanLaunchGames as jest.Mock).mockResolvedValue({
      id: 'player-1',
    });
    service = new FreespinsService(
      softswissAdapter,
      prisma,
      playersService,
      gamesService,
      { getTimezone: jest.fn().mockResolvedValue('UTC') } as any,
    );
  });

  it('issues one SoftSwiss freespin with multiple games', async () => {
    const games = [buildGame('game-1'), buildGame('game-2')];
    const freespin = buildFreespin();

    (prisma.game.findMany as jest.Mock).mockResolvedValue(games);
    (gamesService.assertPlayerCanLaunchGames as jest.Mock).mockResolvedValue({ id: 'player-1' });
    (prisma.freespin.create as jest.Mock).mockResolvedValue(freespin);
    (softswissAdapter.issue as jest.Mock).mockResolvedValue(undefined);

    await expect(
      service.issueFreespin(
        {
          playerId: 'player-1',
          games: ['game-1', 'game-2'],
          freespinsQuantity: 20,
          betLevel: 2,
          validUntil: futureDate(),
        },
        'tenant-1',
      ),
    ).resolves.toBe(freespin);

    expect(prisma.freespin.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          playerId: 'player-1',
          spins: 20,
          betLevel: 2,
          games: {
            create: [{ gameId: 'game-1' }, { gameId: 'game-2' }],
          },
        }),
      }),
    );
    expect(softswissAdapter.issue).toHaveBeenCalledWith(
      freespin,
      { id: 'player-1' },
      games,
    );
  });

  it('rejects games without freespin support', async () => {
    (prisma.game.findMany as jest.Mock).mockResolvedValue([
      buildGame('game-1', { hasFreespins: false }),
    ]);

    await expect(
      service.issueFreespin(
        {
          playerId: 'player-1',
          games: ['game-1'],
          freespinsQuantity: 10,
          validUntil: futureDate(),
        },
        'tenant-1',
      ),
    ).rejects.toThrow(BadRequestException);

    expect(prisma.freespin.create).not.toHaveBeenCalled();
    expect(softswissAdapter.issue).not.toHaveBeenCalled();
  });

  it('marks freespin as failed when SoftSwiss issue fails', async () => {
    const games = [buildGame('game-1')];
    const freespin = buildFreespin();
    const error = new Error('softswiss failed');

    (prisma.game.findMany as jest.Mock).mockResolvedValue(games);
    (gamesService.assertPlayerCanLaunchGames as jest.Mock).mockResolvedValue({ id: 'player-1' });
    (prisma.freespin.create as jest.Mock).mockResolvedValue(freespin);
    (softswissAdapter.issue as jest.Mock).mockRejectedValue(error);

    await expect(
      service.issueFreespin(
        {
          playerId: 'player-1',
          games: ['game-1'],
          freespinsQuantity: 10,
          validUntil: futureDate(),
        },
        'tenant-1',
      ),
    ).rejects.toThrow(error);

    expect(prisma.freespin.update).toHaveBeenCalledWith({
      where: { id: freespin.id },
      data: { status: 'FAILED', failureReason: 'softswiss failed' },
    });
  });

  it('rejects issuing freespins when the player cannot access a linked game', async () => {
    const games = [buildGame('game-1')];
    const error = new BadRequestException('Game is restricted');

    (prisma.game.findMany as jest.Mock).mockResolvedValue(games);
    (gamesService.assertPlayerCanLaunchGames as jest.Mock).mockRejectedValue(error);

    await expect(
      service.issueFreespin(
        {
          playerId: 'player-1',
          games: ['game-1'],
          freespinsQuantity: 10,
          validUntil: futureDate(),
        },
        'tenant-1',
      ),
    ).rejects.toThrow(error);

    expect(prisma.freespin.create).not.toHaveBeenCalled();
    expect(softswissAdapter.issue).not.toHaveBeenCalled();
  });

  it('assigns matching LOGIN trigger campaigns to the event player', async () => {
    const campaign = buildCampaign({
      id: 'campaign-1',
      imageUrl: '__meta:{"triggerType":"LOGIN"}',
    });

    (prisma.freespinCampaign.findMany as jest.Mock).mockResolvedValue([
      campaign,
      buildCampaign({
        id: 'campaign-2',
        imageUrl: '__meta:{"triggerType":"DEPOSIT"}',
      }),
    ]);
    (prisma.freespin.findFirst as jest.Mock).mockResolvedValue(null);
    (prisma.freespin.create as jest.Mock).mockResolvedValue({
      id: 'assignment-1',
    });

    await expect(
      service.assignTriggeredCampaigns(
        {
          payload: {
            userId: 'player-1',
            tenantId: 'tenant-1',
          },
        },
        'LOGIN',
      ),
    ).resolves.toEqual({ assignedCount: 1, skippedCount: 0 });

    expect(prisma.freespinCampaign.findMany).toHaveBeenCalledWith({
      where: expect.objectContaining({
        tenantId: 'tenant-1',
        isActive: true,
      }),
      select: expect.objectContaining({
        games: { select: { gameId: true } },
      }),
    });
    expect(prisma.freespin.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        tenantId: 'tenant-1',
        campaignId: 'campaign-1',
        playerId: 'player-1',
        spins: 10,
        betLevel: 1,
        status: 'PENDING_ACTIVATION',
        games: {
          create: [{ gameId: 'game-1' }],
        },
      }),
    });
  });

  it('does not duplicate an existing triggered freespin assignment', async () => {
    (prisma.freespinCampaign.findMany as jest.Mock).mockResolvedValue([
      buildCampaign({
        id: 'campaign-1',
        imageUrl: '__meta:{"triggerType":"LOGIN"}',
      }),
    ]);
    (prisma.freespin.findFirst as jest.Mock).mockResolvedValue({
      id: 'assignment-1',
    });

    await expect(
      service.assignTriggeredCampaigns(
        {
          payload: {
            userId: 'player-1',
            tenantId: 'tenant-1',
          },
        },
        'LOGIN',
      ),
    ).resolves.toEqual({ assignedCount: 0, skippedCount: 1 });

    expect(prisma.freespin.create).not.toHaveBeenCalled();
  });
});

function futureDate() {
  return new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
}

function buildFreespin() {
  return {
    id: 'issue-1',
    playerId: 'player-1',
    spins: 10,
    betLevel: 1,
    validUntil: new Date(futureDate()),
    payload: null,
    status: 'ISSUED',
    createdAt: new Date(),
  };
}

function buildGame(
  id: string,
  overrides: Partial<{
    aggregatorCode: string;
    hasFreespins: boolean;
    producerName: string;
  }> = {},
) {
  return {
    id,
    externalId: `provider:${id}`,
    producerName: overrides.producerName ?? 'provider',
    hasFreespins: overrides.hasFreespins ?? true,
    aggregator: {
      code: overrides.aggregatorCode ?? 'softswiss',
    },
    producer: {
      id: 'producer-1',
    },
  };
}

function buildCampaign(
  overrides: Partial<{
    id: string;
    imageUrl: string | null;
  }> = {},
) {
  return {
    id: overrides.id ?? 'campaign-1',
    tenantId: 'tenant-1',
    imageUrl: overrides.imageUrl ?? '__meta:{"triggerType":"LOGIN"}',
    spins: 10,
    betLevel: 1,
    activationDays: 7,
    games: [{ gameId: 'game-1' }],
  };
}
