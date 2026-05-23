import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { FreespinFinishRequest } from '../types/freespins/freespin-finish';
import { PrismaService } from '@db/prisma/prisma.service';
import { WalletsInternalService } from '@common/services/wallets-internal.service';
import { PlayersService } from '@common/services/players.service';

@Injectable()
export class FreespinsService {
  constructor(
    private walletsService: WalletsInternalService,
    private playersService: PlayersService,
    private prisma: PrismaService,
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
    const finishedAmount = (() => {
      const n = Number(data.amount);
      return Number.isFinite(n) ? new Prisma.Decimal(n) : null;
    })();

    const walletTx = await this.walletsService.transactionSimulate(
      playerData.tenantId,
      {
        playerId: freespin.playerId,
        amount: data.amount,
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

    await this.prisma.freespin.update({
      where: { id: data.issue_id },
      data: {
        status: 'FINISHED',
        finishedAt: new Date(),
        finishedAmount,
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
}
