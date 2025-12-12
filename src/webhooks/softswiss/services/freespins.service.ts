import { Inject, Injectable } from '@nestjs/common';
import { ConfigType } from '@nestjs/config';

import { FreespinFinishRequest } from '../types/freespins/freespin-finish';
import { PrismaService } from '@db/prisma/prisma.service';
import { WalletsInternalService } from '@common/services/wallets-internal.service';
import { config } from 'src/config';

@Injectable()
export class FreespinsService {
  constructor(
    private walletsService: WalletsInternalService,
    private prisma: PrismaService,
    @Inject(config.KEY) private env: ConfigType<typeof config>,
  ) { }

  private get tenantId() {
    return this.env.tenant.DEFAULT_ID;
  }

  private get defaultCurrency() {
    return 'USD';
  }

  async handleFreespinFinish(data: FreespinFinishRequest) {
    console.log('FREESPIN FINISH', data)
    const freespin = await this.prisma.freespin.findUnique({
      where: { id: data.issue_id }
    })

    if (freespin.status === 'FINISHED') {
      const balanceResponse = await this.walletsService.getBalance(
        freespin.playerId,
        (data as any).currency ?? this.defaultCurrency,
      );
      const balance = this.walletsService.extractBalance(balanceResponse) ?? 0;
      return { balance: balance.toString() }
    }

    await this.prisma.freespin.update({
      where: { id: data.issue_id },
      data: {
        status: 'FINISHED'
      }
    })


    const walletTx = await this.walletsService.transactionSimulate(
      this.tenantId,
      {
        playerId: freespin.playerId,
        amount: Number(data.amount),
        type: 'WIN',
        referenceId: data.issue_id,
      },
    );
    const balance = this.walletsService.extractBalance(walletTx.wallet) ?? 0;
    return { balance: balance.toString() }
  }

}
