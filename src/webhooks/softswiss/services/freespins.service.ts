import { Injectable } from '@nestjs/common';

import { FreespinFinishRequest } from '../types/freespins/freespin-finish';
import { PrismaService } from '@db/prisma/prisma.service';
import { WalletsInternalService } from '@common/services/wallets-internal.service';
import { PlayersService } from '@common/services/players.service';
import { Decimal } from '@prisma/client/runtime/library';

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
    });

    const playerData = await this.playersService.getPlayerData(
      freespin.playerId,
    );

    if (freespin.status === 'FINISHED') {
      const balanceResponse = await this.walletsService.getBalance(
        freespin.playerId,
        (data as any).currency ?? this.defaultCurrency,
      );
      const balance = this.walletsService.extractBalance(balanceResponse) ?? 0;
      return { balance: balance.toString() };
    }

    await this.prisma.freespin.update({
      where: { id: data.issue_id },
      data: {
        status: 'FINISHED',
      },
    });

    const walletTx = await this.walletsService.transactionSimulate(
      playerData.tenantId,
      {
        playerId: freespin.playerId,
        amount: data.amount,
        type: 'WIN',
        referenceId: data.issue_id,
      },
    );
    const balance = this.walletsService.extractBalance(walletTx) ?? 0;
    return { balance: balance.toString() };
  }
}
