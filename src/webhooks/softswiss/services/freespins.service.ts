import {
  Injectable,
} from '@nestjs/common';

import { FreespinFinishRequest } from '../types/freespins/freespin-finish';
import { MockPlayersService } from '@common/mock/mock-players.service';
import { PrismaService } from '@db/prisma/prisma.service';

@Injectable()
export class FreespinsService {
  constructor(
    private playersService: MockPlayersService,
    private prisma: PrismaService,
  ) { }

  async handleFreespinFinish(data: FreespinFinishRequest) {
    console.log('FREESPIN FINISH', data)
    const freespin = await this.prisma.freespin.findUnique({
      where: { id: data.issue_id }
    })

    if (freespin.status === 'FINISHED') {
      const { balance } = await this.playersService.getBalance(freespin.playerId)
      return { balance: balance.toString() }
    }

    await this.prisma.freespin.update({
      where: { id: data.issue_id },
      data: {
        status: 'FINISHED'
      }
    })


    const { balance } = await this.playersService.addAmountToBalance(freespin.playerId, Number(data.amount))
    return { balance: balance.toString() }
  }

}
