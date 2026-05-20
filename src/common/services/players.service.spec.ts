import { PlayersService } from './players.service';

describe('PlayersService', () => {
  const env = {
    players: {
      INTERNAL_SECRET: 'internal-secret',
      SERVICE_URL: 'https://players.test',
    },
  };

  it('uses the internal player endpoint with x-internal-secret', async () => {
    const service = new PlayersService(env as any, {} as any);

    const getSpy = jest.spyOn(service.axiosRef, 'get').mockResolvedValue({
      data: { id: 'player-1', status: 'ACTIVE' },
    } as any);

    await expect(service.getPlayerData('player-1')).resolves.toEqual({
      id: 'player-1',
      status: 'ACTIVE',
    });

    expect(getSpy).toHaveBeenCalledWith('/players/internal/player/player-1', {
      headers: {
        'x-internal-secret': 'internal-secret',
      },
    });
  });

  it('fetches player details through the internal endpoint', async () => {
    const walletsService = {
      extractBalance: jest.fn().mockReturnValue('25.50'),
      getBalance: jest.fn().mockResolvedValue({ currency: 'USD' }),
    };
    const service = new PlayersService(env as any, walletsService as any);

    const getSpy = jest.spyOn(service.axiosRef, 'get').mockResolvedValue({
      data: {
        id: 'player-1',
        birthDate: '1990-01-01T00:00:00.000Z',
        country: 'BR',
        createdAt: '2026-01-01T00:00:00.000Z',
        email: 'player@example.com',
        firstName: 'Test',
        lastName: 'Player',
        nickName: 'test-player',
        registeredAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-02T00:00:00.000Z',
        verificationLevel: 'LEVEL_1',
      },
    } as any);

    await expect(service.getById('player-1', 'tenant-1')).resolves.toMatchObject(
      {
        id: 'player-1',
        currency: 'USD',
        balance: '25.50',
      },
    );

    expect(getSpy).toHaveBeenCalledWith('/players/internal/player/player-1', {
      headers: {
        'x-internal-secret': 'internal-secret',
      },
      params: { tenantId: 'tenant-1' },
    });
  });

  it('rejects players below KYC Level 1 for betting', () => {
    const service = new PlayersService(env as any, {} as any);

    expect(() => service.assertKycLevelOneApproved('LEVEL_0')).toThrow(
      'KYC Level 1 approval is required before betting',
    );
    expect(() => service.assertKycLevelOneApproved('LEVEL_1')).not.toThrow();
  });

  it('uses the configured minimum KYC level for betting', () => {
    const service = new PlayersService(env as any, {} as any);

    expect(() =>
      service.assertKycLevelApproved('LEVEL_0', 'LEVEL_0'),
    ).not.toThrow();
    expect(() =>
      service.assertKycLevelApproved('LEVEL_1', 'LEVEL_2'),
    ).toThrow('KYC LEVEL_2 approval is required before betting');
    expect(() =>
      service.assertKycLevelApproved('LEVEL_2', 'LEVEL_2'),
    ).not.toThrow();
  });
});
