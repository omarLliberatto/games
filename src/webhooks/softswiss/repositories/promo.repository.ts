import { Injectable } from '@nestjs/common';
import { PrismaService } from '@db/prisma/prisma.service';
import { PromoBetRequest } from '../types/promo/promo-bet';
import { PromoTransactionType } from '@prisma/client';
import { PromoPrizeRequest } from '../types/promo/promo-prize';
import { PromoWinRequest } from '../types/promo/promo-win';
import { PromoRollbackRequest } from '../types/promo/promo-rollback';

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
    balanceBefore: number,
    balanceAfter: number,
    type: PromoTransactionType,
  ) {
    const aggregator = await this.prisma.gameAggregator.findUnique({
      where: { code: 'softswiss' },
    });

    return this.prisma.promoTransaction.create({
      data: {
        // TODO: TenantId AND playerId from REQUEST
        playerId: '57761d22-05ac-4de8-951e-95f749fcc3b7',
        tenantId: '57761d22-05ac-4de8-951e-95f749fcc3b7',
        aggregatorId: aggregator.id,
        externalId: data.id,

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

  async createPrizeTransaction(data: PromoPrizeRequest) {
    const aggregator = await this.prisma.gameAggregator.findUnique({
      where: { code: 'softswiss' },
    });

    return this.prisma.promoTransaction.create({
      data: {
        // TODO: TenantId AND playerId from REQUEST
        playerId: '57761d22-05ac-4de8-951e-95f749fcc3b7',
        tenantId: '57761d22-05ac-4de8-951e-95f749fcc3b7',
        aggregatorId: aggregator.id,
        externalId: data.id,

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
