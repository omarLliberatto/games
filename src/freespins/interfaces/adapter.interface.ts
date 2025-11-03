import { Player } from '@common/types/player';
import { Freespin, Prisma } from '@prisma/client';

export interface IFreespinsAdapter {
  issue(data: Freespin, player: Player, game: Prisma.GameGetPayload<{
    include: {
      producer: true,
      aggregator: true,
    }
  }>,
  ): Promise<void>;

  cancel(issueId: string, producerName: string): Promise<void>;
}

