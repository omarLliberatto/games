import { PATH_METADATA } from '@nestjs/common/constants';
import { Decimal } from '@prisma/client/runtime/library';
import { SKIP_PLAYER_BLOCKED_GUARD_KEY } from '@common/guards/player-blocked.guard';
import { IS_PUBLIC_KEY } from 'src/submodules/sm-play-common';

import { GamesController } from './games.controller';
import { GamesService } from './games.service';

describe('GamesController', () => {
  let controller: GamesController;

  const gamesService = {
    getRealLauncher: jest.fn(),
    getRolloverMetadata: jest.fn(),
    getPlayerTransactionsExport: jest.fn(),
  } as unknown as GamesService;

  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-04-22T12:00:00.000Z'));
    controller = new GamesController(gamesService);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('exports casino transactions using playerId from path and tenantId from header', async () => {
    (gamesService.getPlayerTransactionsExport as jest.Mock).mockResolvedValue([
      {
        balanceAfter: new Decimal('120.00'),
        balanceBefore: new Decimal('100.00'),
        betAmount: new Decimal('10.00'),
        createdAt: new Date('2026-04-01T12:30:00.000Z'),
        currency: 'USD',
        game: { title: 'Lucky Seven' },
        jackpotAmount: new Decimal('5.00'),
        type: 'WIN',
        winAmount: new Decimal('20.00'),
      },
      {
        balanceAfter: new Decimal('90.00'),
        balanceBefore: new Decimal('100.00'),
        betAmount: new Decimal('10.00'),
        createdAt: new Date('2026-04-01T12:00:00.000Z'),
        currency: 'USD',
        game: { title: 'Lucky Seven' },
        jackpotAmount: null,
        type: 'BET',
        winAmount: null,
      },
    ]);

    const res = createResponseMock();
    const filters = {
      currency: 'USD',
      dateFrom: new Date('2026-04-01T00:00:00.000Z'),
      dateTo: new Date('2026-04-01T23:59:59.999Z'),
      gameId: '35a228c1-1198-4286-b45b-ae4da0bd2e60',
      types: ['BET', 'WIN'],
    };

    await controller.exportPlayerTransactionsCsv(
      '58c8277e-ef0f-4ea9-b36d-48a58e5b7677',
      'tenant-abc',
      filters as any,
      res as any,
    );

    expect(gamesService.getPlayerTransactionsExport).toHaveBeenCalledWith(
      '58c8277e-ef0f-4ea9-b36d-48a58e5b7677',
      'tenant-abc',
      filters,
    );
    expect(res.setHeader).toHaveBeenCalledWith(
      'Content-Type',
      'text/csv; charset=utf-8',
    );
    expect(res.setHeader).toHaveBeenCalledWith(
      'Content-Disposition',
      'attachment; filename="player-casino-transactions-58c8277e-ef0f-4ea9-b36d-48a58e5b7677-2026-04-22.csv"',
    );
    expect(res.send).toHaveBeenCalledWith(
      [
        'Fecha/Hora,Tenant,Origen,Juego,Apuesta,Ganancia total,Ganancias,Saldo Antes,Saldo despues,Moneda',
        '01/04/2026 12:30,tenant-abc,Juego,Lucky Seven,10,25,20,100,120,USD',
        '01/04/2026 12:00,tenant-abc,Juego,Lucky Seven,10,0,-10,100,90,USD',
      ].join('\n'),
    );
  });

  it('exports freespin history rows with source and balances', async () => {
    (gamesService.getPlayerTransactionsExport as jest.Mock).mockResolvedValue([
      {
        balanceAfter: new Decimal('120.00'),
        balanceBefore: new Decimal('100.00'),
        betAmount: '0',
        createdAt: new Date('2026-04-01T12:30:00.000Z'),
        currency: 'USD',
        game: { title: 'Lucky Seven' },
        jackpotAmount: '0',
        source: 'FREESPIN',
        type: 'WIN',
        winAmount: new Decimal('20.00'),
      },
    ]);

    const res = createResponseMock();

    await controller.exportPlayerTransactionsCsv(
      '58c8277e-ef0f-4ea9-b36d-48a58e5b7677',
      'tenant-abc',
      {} as any,
      res as any,
    );

    expect(res.send).toHaveBeenCalledWith(
      [
        'Fecha/Hora,Tenant,Origen,Juego,Apuesta,Ganancia total,Ganancias,Saldo Antes,Saldo despues,Moneda',
        '01/04/2026 12:30,tenant-abc,Free Spin,Lucky Seven,0,20,20,100,120,USD',
      ].join('\n'),
    );
  });

  it('returns a CSV with only headers when there are no transactions', async () => {
    (gamesService.getPlayerTransactionsExport as jest.Mock).mockResolvedValue(
      [],
    );

    const res = createResponseMock();

    await controller.exportPlayerTransactionsCsv(
      '58c8277e-ef0f-4ea9-b36d-48a58e5b7677',
      'tenant-abc',
      {} as any,
      res as any,
    );

    expect(res.send).toHaveBeenCalledWith(
      'Fecha/Hora,Tenant,Origen,Juego,Apuesta,Ganancia total,Ganancias,Saldo Antes,Saldo despues,Moneda',
    );
  });

  it('exposes rollover metadata as a public games endpoint', () => {
    const handler = GamesController.prototype.getRolloverMetadata;

    expect(Reflect.getMetadata(PATH_METADATA, handler)).toBe(
      'games/rollover-metadata',
    );
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, handler)).toBe(true);
    expect(Reflect.getMetadata(SKIP_PLAYER_BLOCKED_GUARD_KEY, handler)).toBe(
      true,
    );
  });

  it('delegates rollover metadata lookup to the service', async () => {
    const body = {
      gameIds: ['game-1'],
      categories: ['Slots'],
    };
    const response = {
      games: [],
      categories: [{ category: 'slots', exists: true }],
      missingGameIds: ['game-1'],
      missingCategories: [],
    };

    (gamesService.getRolloverMetadata as jest.Mock).mockResolvedValue(response);

    await expect(controller.getRolloverMetadata(body)).resolves.toBe(response);
    expect(gamesService.getRolloverMetadata).toHaveBeenCalledWith(body);
  });

  it('passes launch locale from request body to the service', () => {
    (gamesService.getRealLauncher as jest.Mock).mockReturnValue({
      launch_url: 'https://example.com/game',
    });

    controller.launchGame(
      {
        gameId: 'game-1',
        playerId: 'player-1',
        locale: 'pt',
      },
      {
        headers: {
          'x-tenant-id': 'tenant-abc',
          'user-agent': 'Mozilla/5.0',
        },
        ip: '127.0.0.1',
        player: { id: 'player-1', tenant_id: 'tenant-abc' },
      } as any,
    );

    expect(gamesService.getRealLauncher).toHaveBeenCalledWith(
      expect.objectContaining({
        gameId: 'game-1',
        locale: 'pt',
        playerId: 'player-1',
        playerIp: '127.0.0.1',
      }),
      'tenant-abc',
    );
  });

  it('uses the Forwarded header IP for launch requests before proxy-private headers', () => {
    (gamesService.getRealLauncher as jest.Mock).mockReturnValue({
      launch_url: 'https://example.com/game',
    });

    controller.launchGame(
      {
        gameId: 'game-1',
        playerId: 'player-1',
        locale: 'es',
      },
      {
        headers: {
          forwarded:
            'for=181.94.250.64;host=8eijmsr2mh.execute-api.us-east-1.amazonaws.com;proto=https',
          'user-agent': 'Mozilla/5.0',
          'x-forwarded-for': '10.1.25.47',
          'x-real-ip': '10.1.25.47',
          'x-tenant-id': 'tenant-abc',
        },
        ip: '10.1.25.47',
        player: { id: 'player-1', tenant_id: 'tenant-abc' },
      } as any,
    );

    expect(gamesService.getRealLauncher).toHaveBeenCalledWith(
      expect.objectContaining({
        gameId: 'game-1',
        playerId: 'player-1',
        playerIp: '181.94.250.64',
      }),
      'tenant-abc',
    );
  });

  it('skips private proxy IPs in x-forwarded-for for launch requests', () => {
    (gamesService.getRealLauncher as jest.Mock).mockReturnValue({
      launch_url: 'https://example.com/game',
    });

    controller.launchGame(
      {
        gameId: 'game-1',
        playerId: 'player-1',
        locale: 'es',
      },
      {
        headers: {
          'user-agent': 'Mozilla/5.0',
          'x-forwarded-for': '10.1.25.47, 181.94.250.64',
          'x-real-ip': '10.1.25.47',
          'x-tenant-id': 'tenant-abc',
        },
        ip: '10.1.25.47',
        player: { id: 'player-1', tenant_id: 'tenant-abc' },
      } as any,
    );

    expect(gamesService.getRealLauncher).toHaveBeenCalledWith(
      expect.objectContaining({
        gameId: 'game-1',
        playerId: 'player-1',
        playerIp: '181.94.250.64',
      }),
      'tenant-abc',
    );
  });
});

function createResponseMock() {
  return {
    send: jest.fn(),
    setHeader: jest.fn(),
  };
}
