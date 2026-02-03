import { Injectable, Inject } from '@nestjs/common';
import { Prisma, Freespin } from '@prisma/client';

import { IFreespinsAdapter } from '../interfaces/adapter.interface';
import { SoftSwissHttpService } from '@common/services/softswiss-http.service';
import { ConfigType } from '@nestjs/config';
import { config } from 'src/config';
import { Player } from '@common/types/player';
import { lastValueFrom } from 'rxjs';



@Injectable()
export class SoftswissFreespinsAdapter implements IFreespinsAdapter {
  constructor(
    @Inject(config.KEY) private env: ConfigType<typeof config>,
    private http: SoftSwissHttpService,
  ) {
  }

  async issue(data: Freespin, player: Player, game: Prisma.GameGetPayload<{ include: {
      aggregator: true,
      producer: true,
    }
  }>) {
    const payload = {
      casino_id: this.env.softswiss.CASINO_ID,
      issue_id: data.id,
      games: [
        game.externalId,
      ],
      freespins_quantity: data.spins,
      bet_level: data.betLevel,
      valid_until: data.validUntil,
      player,
    }

    const response = await lastValueFrom(this.http.post('v2/casino_a8r.Freespins/Issue', payload))
    console.log(response.data)
  }

  async cancel(issueId: string, producerName: string) {
    const payload = {
      casino_id: this.env.softswiss.CASINO_ID,
      issue_id: issueId,
      provider: producerName,
    }

    console.log('[FREESPIN CANCEL PAYLOAD]:', JSON.stringify(payload))

    const response = await lastValueFrom(this.http.post('v2/casino_a8r.Freespins/Cancel', payload))
    console.log(response.data)
  }
}
