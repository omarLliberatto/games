import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { PromoRepository } from '../repositories/promo.repository';
import { PromoBetRequest } from '../types/promo/promo-bet';
import { PromoPrizeRequest } from '../types/promo/promo-prize';
import { PromoWinRequest } from '../types/promo/promo-win';
import { PromoRollbackRequest } from '../types/promo/promo-rollback';
import { WalletsInternalService } from '@common/services/wallets-internal.service';
import { PlayersService } from '@common/services/players.service';
import { GamesRepository } from 'src/games/games.repository';
import { Decimal } from '@prisma/client/runtime/library';

@Injectable()
export class PromoService {
  constructor(
    private walletsService: WalletsInternalService,
    private playersService: PlayersService,
    private promoRepository: PromoRepository,
    private gamesRepository: GamesRepository,
  ) {}

  private async getWalletBalance(playerId: string, currency: string) {
    const balanceResponse = await this.walletsService.getBalance(
      playerId,
      currency,
    );
    const balance = this.walletsService.extractBalance(balanceResponse);
    if (balance === null) throw new NotFoundException('Player not found');
    return balance;
  }

  async handleBet(data: PromoBetRequest) {
    const playerData = await this.playersService.getPlayerData(data.player_id);
    this.playersService.assertKycLevelOneApproved(
      playerData.verificationLevel,
    );
    const tenantId = playerData.tenantId;

    // Check if producer is excluded for this tenant
    const exclusionCheck = await this.gamesRepository.isProducerExcludedByName(
      data.provider,
      tenantId,
    );

    if (exclusionCheck.isExcluded) {
      throw new ForbiddenException({
        isRaw: true,
        body: {
          code: 'producer_excluded',
          msg:
            exclusionCheck.reason ||
            'Game producer is excluded for this tenant',
          meta: {
            api_code: '403',
          },
        },
      });
    }

    const beforeBalance = await this.getWalletBalance(
      data.player_id,
      data.currency,
    );

    if (+data.amount > Number(beforeBalance))
      throw new BadRequestException({
        isRaw: true,
        body: {
          code: 'invalid_argument',
          msg: 'Player has not enough funds to process an action',
          meta: {
            api_code: '100',
            balance: beforeBalance.toString(),
          },
        },
      });

    const walletTx = await this.walletsService.transactionSimulate(
      playerData.tenantId,
      {
        playerId: data.player_id,
        amount: data.amount,
        type: 'BET',
        referenceId: data.id,
      },
    );
    const afterBalance =
      this.walletsService.extractBalance(walletTx) ?? beforeBalance;

    const promoBet = await this.promoRepository.createPromoTransaction(
      data,
      beforeBalance,
      afterBalance,
      'BET',
      playerData.tenantId,
      walletTx.id,
    );

    return {
      id: promoBet.externalId,
      balance: afterBalance.toString(),
      id_casino: promoBet.id,
      processed_at: promoBet.processedAt.toISOString(),
      bonus_amount: promoBet.amount.toString(),
    };
  }

  async handleWin(data: PromoWinRequest) {
    const playerData = await this.playersService.getPlayerData(data.player_id);
    const tenantId = playerData.tenantId;

    // Check if producer is excluded for this tenant
    const exclusionCheck = await this.gamesRepository.isProducerExcludedByName(
      data.provider,
      tenantId,
    );

    if (exclusionCheck.isExcluded) {
      throw new ForbiddenException({
        isRaw: true,
        body: {
          code: 'producer_excluded',
          msg:
            exclusionCheck.reason ||
            'Game producer is excluded for this tenant',
          meta: {
            api_code: '403',
          },
        },
      });
    }

    const beforeBalance = await this.getWalletBalance(
      data.player_id,
      data.currency,
    );

    const walletTx = await this.walletsService.transactionSimulate(
      playerData.tenantId,
      {
        playerId: data.player_id,
        amount: data.amount,
        type: 'WIN',
        referenceId: data.id,
      },
    );
    const afterBalance =
      this.walletsService.extractBalance(walletTx) ?? beforeBalance;

    const promoWin = await this.promoRepository.createPromoTransaction(
      data,
      beforeBalance,
      afterBalance,
      'WIN',
      playerData.tenantId,
      walletTx.id,
    );

    return {
      id: promoWin.externalId,
      balance: afterBalance.toString(),
      id_casino: promoWin.id,
      processed_at: promoWin.processedAt.toISOString(),
      bonus_amount: promoWin.amount.toString(),
    };
  }

  async handlePrize(data: PromoPrizeRequest) {
    const playerData = await this.playersService.getPlayerData(data.player_id);
    const transaction = await this.promoRepository.createPrizeTransaction(
      data,
      playerData.tenantId,
    );

    return {
      id: transaction.externalId,
      id_casino: transaction.id,
      processed_at: transaction.processedAt.toISOString(),
    };
  }

  async handleRollback(data: PromoRollbackRequest) {
    const transaction = await this.promoRepository.findByExternalId(
      data.original_id,
    );

    if (!transaction) throw new NotFoundException('Transaction not found');
    if (transaction.status === 'ROLLED_BACK')
      return {
        id: data.id,
        balance: await this.getWalletBalance(data.player_id, data.currency),
        id_casino: transaction.id,
        processed_at: transaction.updatedAt.toISOString(),
        bonus_amount: transaction.amount.toFixed(12),
      };

    if (transaction.type !== 'BET')
      throw new BadRequestException({
        isRaw: true,
        body: {
          code: 'invalid_argument',
          msg: 'Cannot rollback a non-BET transaction',
          meta: {
            api_code: '400',
          },
        },
      });

    // Get tenantId from the existing transaction (not from header or player data)
    const tenantId = transaction.tenantId;

    const walletTx = await this.walletsService.transactionSimulate(tenantId, {
      playerId: data.player_id,
      amount: transaction.amount.toFixed(12),
      type: 'BET_REVERSAL',
      referenceId: data.id,
    });
    const balance =
      this.walletsService.extractBalance(walletTx) ??
      (await this.getWalletBalance(data.player_id, data.currency));
    const rolledBack = await this.promoRepository.handleRollback(data);

    return {
      id: data.id,
      balance: balance.toString(),
      id_casino: transaction.id,
      processed_at: rolledBack.updatedAt.toISOString(),
      bonus_amount: rolledBack.amount.toString(),
    };
  }
}
