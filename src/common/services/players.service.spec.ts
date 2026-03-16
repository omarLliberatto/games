import { PlayersService } from './players.service';

describe('PlayersService', () => {
  it('uses the internal player endpoint with x-internal-secret', async () => {
    const service = new PlayersService(
      {
        players: {
          INTERNAL_SECRET: 'internal-secret',
          SERVICE_URL: 'https://players.test',
        },
      } as any,
      {} as any,
    );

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

  it('rejects players below KYC Level 1 for betting', () => {
    const service = new PlayersService(
      {
        players: {
          INTERNAL_SECRET: 'internal-secret',
          SERVICE_URL: 'https://players.test',
        },
      } as any,
      {} as any,
    );

    expect(() => service.assertKycLevelOneApproved('LEVEL_0')).toThrow(
      'KYC Level 1 approval is required before betting',
    );
    expect(() => service.assertKycLevelOneApproved('LEVEL_1')).not.toThrow();
  });
});
