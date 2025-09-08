import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PromoRepository } from '../repositories/promo.repository';
import { PromoBetRequest } from '../types/promo/promo-bet';
import { MockPlayersService } from '@common/mock/mock-players.service';
import { PromoPrizeRequest } from '../types/promo/promo-prize';
import { PromoWinRequest } from '../types/promo/promo-win';
import { PromoRollbackRequest } from '../types/promo/promo-rollback';

@Injectable()
export class PromoService {
  constructor(
    private playersService: MockPlayersService,
    private promoRepository: PromoRepository,
  ) {}

  async handleBet(data: PromoBetRequest) {
    const beforePlayer = this.playersService.getById(data.player_id);
    if (!beforePlayer) throw new NotFoundException('Player not found');

    if (+data.amount > beforePlayer.balance)
      throw new BadRequestException({
        isRaw: true,
        body: {
          code: 'invalid_argument',
          msg: 'Player has not enough funds to process an action',
          meta: {
            api_code: '100',
            balance: beforePlayer.balance.toString(),
          },
        },
      });

    const afterPlayer = await this.playersService.substractAmountToBalance(
      data.player_id,
      Number(data.amount),
    );

    const promoBet = await this.promoRepository.createPromoTransaction(
      data,
      beforePlayer.balance,
      afterPlayer.balance,
      'BET',
    );

    return {
      id: promoBet.externalId,
      balance: afterPlayer.balance.toFixed(12),
      id_casino: promoBet.id,
      processed_at: promoBet.processedAt.toISOString(),
      bonus_amount: promoBet.amount.toFixed(12),
    };
  }

  async handleWin(data: PromoWinRequest) {
    const beforePlayer = this.playersService.getById(data.player_id);
    if (!beforePlayer) throw new NotFoundException('Player not found');

    const afterPlayer = await this.playersService.addAmountToBalance(
      data.player_id,
      Number(data.amount),
    );

    const promoBet = await this.promoRepository.createPromoTransaction(
      data,
      beforePlayer.balance,
      afterPlayer.balance,
      'WIN',
    );

    return {
      id: promoBet.externalId,
      balance: afterPlayer.balance.toFixed(12),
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
    const player = await this.playersService.getById(data.player_id);

    const transaction = await this.promoRepository.findByExternalId(
      data.original_id,
    );

    if (!transaction) throw new NotFoundException('Transaction not found');
    if (transaction.status === 'ROLLED_BACK')
      return {
        id: data.id,
        balance: player.balance.toFixed(12),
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

    const newBalance = this.playersService.addAmountToBalance(
      'player-id',
      +transaction.amount,
    );
    const rolledBack = await this.promoRepository.handleRollback(data);

    return {
      id: data.id,
      balance: newBalance.balance.toFixed(12),
      id_casino: transaction.id,
      processed_at: rolledBack.updatedAt.toISOString(),
      bonus_amount: rolledBack.amount.toFixed(12),
    };
  }
}
