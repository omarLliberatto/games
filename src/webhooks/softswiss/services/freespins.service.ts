import {
  BadRequestException,
  Injectable,
  Logger,
  Optional,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { FreespinFinishRequest } from '../types/freespins/freespin-finish';
import { PrismaService } from '@db/prisma/prisma.service';
import { WalletsInternalService } from '@common/services/wallets-internal.service';
import { PlayersService } from '@common/services/players.service';
import { AuditService } from 'src/audit/audit.service';

@Injectable()
export class FreespinsService {
  private readonly logger = new Logger(FreespinsService.name);

  constructor(
    private walletsService: WalletsInternalService,
    private playersService: PlayersService,
    private prisma: PrismaService,
    @Optional() private auditService?: AuditService,
  ) {}

  private get defaultCurrency() {
    return 'USD';
  }

  async handleFreespinFinish(data: FreespinFinishRequest) {
    const freespin = await this.prisma.freespin.findUnique({
      where: { id: data.issue_id },
      include: {
        games: {
          select: {
            game: {
              select: {
                externalId: true,
              },
            },
          },
        },
        campaign: {
          select: {
            maxPrizeAmount: true,
          },
        },
      },
    });

    if (!freespin) {
      throw this.softswissInvalidArgument(
        'Freespin issue was not found',
        '404',
      );
    }

    const playerData = await this.playersService.getPlayerData(
      freespin.playerId,
    );
    const currency = await this.resolveCurrency(
      data.currency,
      freespin.playerId,
    );
    const realWalletBalance = await this.walletsService.getMainBalance(
      freespin.playerId,
      currency,
      playerData.tenantId,
    );

    if (freespin.status === 'FINISHED') {
      const balance =
        this.walletsService.extractBalance(realWalletBalance) ?? 0;
      return { balance: balance.toString() };
    }

    const gameExternalId = freespin.games[0]?.game.externalId;
    if (!gameExternalId) {
      throw this.softswissInvalidArgument(
        'Freespin issue has no linked games',
        '400',
      );
    }

    // Capture the payout amount for downstream NGR accounting (consumed by
    // the Optimove daily-aggregation endpoint). The webhook always sends a
    // string-typed amount; an unparseable value leaves the field NULL rather
    // than corrupting the row.
    const amountOriginal = this.parseDecimal(data.amount);
    const maxPrizeAmount = freespin.campaign?.maxPrizeAmount ?? null;
    const amountCredited = this.applyPrizeCap(amountOriginal, maxPrizeAmount);
    const isCapped =
      amountOriginal !== null &&
      maxPrizeAmount !== null &&
      amountOriginal.gt(maxPrizeAmount);
    const amountToCredit = isCapped
      ? (amountCredited?.toString() ?? data.amount)
      : data.amount;
    const finishedAmount = amountCredited;

    const walletTx = await this.walletsService.transactionSimulate(
      playerData.tenantId,
      {
        playerId: freespin.playerId,
        amount: amountToCredit,
        type: 'WIN',
        referenceId: data.issue_id,
        gameId: gameExternalId,
        ...(realWalletBalance.walletId
          ? { walletId: realWalletBalance.walletId }
          : {}),
        lockWithdraw: true,
        description: `Mini carga por free spins ganadas (${data.issue_id})`,
        source: 'Free Spins',
        category: 'CASINO',
      },
    );

    await this.auditService?.logSignificantEvent({
      tableName: 'freespin_win_credits',
      recordId: data.issue_id,
      action: 'CREATE',
      userId: freespin.playerId,
      reason: 'Mini carga por free spins ganadas',
      newData: {
        playerId: freespin.playerId,
        tenantId: playerData.tenantId,
        freespinId: data.issue_id,
        gameId: gameExternalId,
        amountOriginal: data.amount,
        amountCredited: amountToCredit,
        lockedWithdraw: true,
        walletTransactionId: this.getWalletTransactionId(walletTx),
      },
    });

    const payoutWalletType = this.resolvePayoutWalletType(
      walletTx.type,
      data.issue_id,
      freespin.playerId,
    );

    await this.prisma.freespin.update({
      where: { id: data.issue_id },
      data: {
        status: 'FINISHED',
        finishedAt: new Date(),
        finishedAmount,
        payoutWalletType,
        currency,
      },
    });

    const balance = this.walletsService.extractBalance(walletTx) ?? 0;
    return { balance: balance.toString() };
  }

  private async resolveCurrency(
    currency: string | undefined,
    playerId: string,
  ) {
    if (currency) return currency;

    const balance = await this.walletsService.getBalance(playerId);
    return balance.currency ?? this.defaultCurrency;
  }

  private softswissInvalidArgument(message: string, apiCode: string) {
    return new BadRequestException({
      isRaw: true,
      body: {
        code: 'invalid_argument',
        msg: message,
        meta: {
          api_code: apiCode,
          api_message: message,
        },
      },
    });
  }

  private parseDecimal(value: string) {
    try {
      const decimal = new Prisma.Decimal(value);
      return decimal.isFinite() ? decimal : null;
    } catch {
      return null;
    }
  }

  private applyPrizeCap(
    amount: Prisma.Decimal | null,
    maxPrizeAmount: Prisma.Decimal | null,
  ) {
    if (!amount) return null;
    if (!maxPrizeAmount) return amount;
    return amount.gt(maxPrizeAmount) ? maxPrizeAmount : amount;
  }

  private resolvePayoutWalletType(
    walletType: string | null | undefined,
    freespinId: string,
    playerId: string,
  ): 'REAL' | 'BONUS' | null {
    if (walletType === 'BONUS') return 'BONUS';
    if (
      walletType === 'REAL' ||
      walletType === 'REAL_USED' ||
      walletType === 'REAL_UNUSED'
    ) {
      return 'REAL';
    }
    // Wallet service returned an unexpected/missing type. Leave the column NULL
    // so this freespin is excluded from NGR rather than silently counted as REAL.
    this.logger.warn(
      `freespin ${freespinId} (player ${playerId}) finished with unknown walletType=${String(walletType)}; payoutWalletType left NULL`,
    );
    return null;
  }

  private getWalletTransactionId(walletTx: unknown) {
    if (!walletTx || typeof walletTx !== 'object' || !('id' in walletTx)) {
      return undefined;
    }

    const id = (walletTx as { id?: unknown }).id;
    return id === undefined || id === null ? undefined : String(id);
  }
}
