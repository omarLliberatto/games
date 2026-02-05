import {
  BadRequestException,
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
import { Decimal } from '@prisma/client/runtime/library';

@Injectable()
export class PromoService {
  constructor(
    private walletsService: WalletsInternalService,
    private playersService: PlayersService,
    private promoRepository: PromoRepository,
  ) { }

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
    const playerData = await this.playersService.getPlayerData(data.player_id)

    const beforeBalance = await this.getWalletBalance(
      data.player_id,
      data.currency,
    );

    if (+data.amount > beforeBalance)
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
        amount: Decimal(data.amount),
        type: 'BET',
        referenceId: data.id,
      }
    );
    const afterBalance =
      this.walletsService.extractBalance(walletTx) ?? beforeBalance;

    const promoBet = await this.promoRepository.createPromoTransaction(
      data,
      beforeBalance,
      afterBalance,
      'BET',
      playerData.tenantId,
      walletTx.id
    );


    return {
      id: promoBet.externalId,
      balance: afterBalance.toString(),
      id_casino: promoBet.id,
      processed_at: promoBet.processedAt.toISOString(),
      bonus_amount: promoBet.amount.toString()
    };
  }

  async handleWin(data: PromoWinRequest) {
    const playerData = await this.playersService.getPlayerData(data.player_id)

    const beforeBalance = await this.getWalletBalance(
      data.player_id,
      data.currency,
    );

    const walletTx = await this.walletsService.transactionSimulate(
      playerData.tenantId, {
      playerId: data.player_id,
      amount: Decimal(data.amount),
      type: 'WIN',
      referenceId: data.id,
    });
    const afterBalance =
      this.walletsService.extractBalance(walletTx) ?? beforeBalance;

    const promoBet = await this.promoRepository.createPromoTransaction(
      data,
      beforeBalance,
      afterBalance,
      'WIN',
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

  async handlePrize(data: PromoPrizeRequest) {
    const playerData = await this.playersService.getPlayerData(data.player_id)
    const transaction = await this.promoRepository.createPrizeTransaction(data, playerData.tenantId);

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
        balance: (
          await this.getWalletBalance(data.player_id, data.currency)
        ).toFixed(12),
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

    const playerData = await this.playersService.getPlayerData(data.player_id)

    const walletTx = await this.walletsService.transactionSimulate(
      playerData.tenantId,
      {
        playerId: data.player_id,
        amount: Decimal(transaction.amount),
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
