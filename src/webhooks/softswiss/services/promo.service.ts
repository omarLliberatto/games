import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PromoRepository } from '../repositories/promo.repository';
import { PromoBetRequest } from '../types/promo/promo-bet';
import { PromoPrizeRequest } from '../types/promo/promo-prize';
import { PromoWinRequest } from '../types/promo/promo-win';
import { PromoRollbackRequest } from '../types/promo/promo-rollback';
import { WalletsInternalService } from '@common/services/wallets-internal.service';
import { ConfigType } from '@nestjs/config';
import { config } from 'src/config';

@Injectable()
export class PromoService {
  constructor(
    private walletsService: WalletsInternalService,
    private promoRepository: PromoRepository,
    @Inject(config.KEY) private env: ConfigType<typeof config>,
  ) {}

  private get tenantId() {
    return this.env.tenant.DEFAULT_ID;
  }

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
      this.tenantId,
      {
        playerId: data.player_id,
        amount: Number(data.amount),
        type: 'BET',
        referenceId: data.id,
      }
  );
    const afterBalance =
      this.walletsService.extractBalance(walletTx.wallet) ?? beforeBalance;

    const promoBet = await this.promoRepository.createPromoTransaction(
      data,
      beforeBalance,
      afterBalance,
      'BET',
    );

    return {
      id: promoBet.externalId,
      balance: afterBalance.toFixed(12),
      id_casino: promoBet.id,
      processed_at: promoBet.processedAt.toISOString(),
      bonus_amount: promoBet.amount.toFixed(12),
    };
  }

  async handleWin(data: PromoWinRequest) {
    const beforeBalance = await this.getWalletBalance(
      data.player_id,
      data.currency,
    );

    const walletTx = await this.walletsService.transactionSimulate(
      this.tenantId,{
      playerId: data.player_id,
      amount: Number(data.amount),
      type: 'WIN',
      referenceId: data.id,
    });
    const afterBalance =
      this.walletsService.extractBalance(walletTx.wallet) ?? beforeBalance;

    const promoBet = await this.promoRepository.createPromoTransaction(
      data,
      beforeBalance,
      afterBalance,
      'WIN',
    );

    return {
      id: promoBet.externalId,
      balance: afterBalance.toFixed(12),
      id_casino: promoBet.id,
      processed_at: promoBet.processedAt.toISOString(),
      bonus_amount: promoBet.amount.toFixed(12),
    };
  }

  async handlePrize(data: PromoPrizeRequest) {
    const transaction = await this.promoRepository.createPrizeTransaction(data);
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

    const walletTx = await this.walletsService.transactionSimulate(
      this.tenantId,
      {
      playerId: data.player_id,
      amount: Number(transaction.amount),
      type: 'BET_REVERSAL',
      referenceId: data.id,
      });
    const balance =
      this.walletsService.extractBalance(walletTx.wallet) ??
      (await this.getWalletBalance(data.player_id, data.currency));
    const rolledBack = await this.promoRepository.handleRollback(data);

    return {
      id: data.id,
      balance: balance.toFixed(12),
      id_casino: transaction.id,
      processed_at: rolledBack.updatedAt.toISOString(),
      bonus_amount: rolledBack.amount.toFixed(12),
    };
  }
}
