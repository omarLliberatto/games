import { ForbiddenException } from '@nestjs/common';

import { WalletsInternalService } from '@common/services/wallets-internal.service';
import { PlayersService } from '@common/services/players.service';
import { GamesRepository } from 'src/games/games.repository';

import { PromoRepository } from '../repositories/promo.repository';
import { PromoBetRequest } from '../types/promo/promo-bet';
import { PromoService } from './promo.service';

describe('PromoService', () => {
  let service: PromoService;

  const walletsService = {
    extractBalance: jest.fn(),
    getBalance: jest.fn(),
    transactionSimulate: jest.fn(),
  } as unknown as WalletsInternalService;

  const playersService = {
    assertKycLevelOneApproved: jest.fn(),
    getPlayerData: jest.fn(),
  } as unknown as PlayersService;

  const promoRepository = {
    createPromoTransaction: jest.fn(),
  } as unknown as PromoRepository;

  const gamesRepository = {
    isProducerExcludedByName: jest.fn(),
  } as unknown as GamesRepository;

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

    service = new PromoService(
      walletsService,
      playersService,
      promoRepository,
      gamesRepository,
    );
  });

  it('rejects promo bets for LEVEL_0 players', async () => {
    (playersService.getPlayerData as jest.Mock).mockResolvedValue({
      tenantId: 'tenant-1',
      verificationLevel: 'LEVEL_0',
    });

    await expect(service.handleBet(buildPromoBet())).rejects.toThrow(
      'KYC Level 1 approval is required before betting',
    );

    expect(gamesRepository.isProducerExcludedByName).not.toHaveBeenCalled();
    expect(walletsService.transactionSimulate).not.toHaveBeenCalled();
    expect(promoRepository.createPromoTransaction).not.toHaveBeenCalled();
  });
});

function buildPromoBet(): PromoBetRequest {
  return {
    amount: '10.000000000000',
    currency: 'USD',
    event_id: 'event-1',
    event_type: 'promo_bet',
    id: 'promo-bet-1',
    player_id: 'player-1',
    provider: 'softswiss',
  };
}
