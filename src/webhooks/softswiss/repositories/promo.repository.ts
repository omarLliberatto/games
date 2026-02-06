import { Injectable } from '@nestjs/common';
import { PrismaService } from '@db/prisma/prisma.service';
import { PromoBetRequest } from '../types/promo/promo-bet';
import { PromoTransactionType } from '@prisma/client';
import { PromoPrizeRequest } from '../types/promo/promo-prize';
import { PromoWinRequest } from '../types/promo/promo-win';
import { PromoRollbackRequest } from '../types/promo/promo-rollback';
import { NOT_APPLICABLE_WALLET_KEY } from './sessions-bets.repository';

@Injectable()
export class PromoRepository {
  constructor(private prisma: PrismaService) {}

  async findByExternalId(externalId: string) {
    return this.prisma.promoTransaction.findUnique({
      where: { externalId },
    });
  }

  async createPromoTransaction(
    data: PromoBetRequest | PromoWinRequest,
    balanceBefore: string,
    balanceAfter: string,
    type: PromoTransactionType,
    tenantId: string,
    walletId: string,
  ) {
    const aggregator = await this.prisma.gameAggregator.findUnique({
      where: { code: 'softswiss' },
    });

    return this.prisma.promoTransaction.create({
      data: {
        playerId: data.player_id,
        tenantId: tenantId,
        aggregatorId: aggregator.id,
        externalId: data.id,
        walletId,

        type,
        status: 'OK',
        currency: data.currency,
        balanceBefore,
        balanceAfter,
        amount: data.amount,
        eventId: data.event_id,
        eventType: data.event_type,
        details: (data as any).details || undefined,
      },
    });
  }

  async createPrizeTransaction(data: PromoPrizeRequest, tenantId: string) {
    const aggregator = await this.prisma.gameAggregator.findUnique({
      where: { code: 'softswiss' },
    });

    return this.prisma.promoTransaction.create({
      data: {
        playerId: data.player_id,
        tenantId: tenantId,
        aggregatorId: aggregator.id,
        externalId: data.id,
        walletId: NOT_APPLICABLE_WALLET_KEY,
        type: 'PRIZE',
        status: 'OK',
        prizeDetails: data.prize,
        eventId: data.event_id,
        eventType: data.event_type,
      },
    });
  }

  async handleRollback(data: PromoRollbackRequest) {
    return this.prisma.promoTransaction.update({
      where: { externalId: data.original_id },
      data: {
        status: 'ROLLED_BACK',
        rollbackId: data.id,
      },
    });
  }
}
