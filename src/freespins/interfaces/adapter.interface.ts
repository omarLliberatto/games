import { Player } from '@common/types/player';
import { Freespin, Prisma } from '@prisma/client';

export type FreespinIssueGame = Prisma.GameGetPayload<{
  include: {
    producer: true;
    aggregator: true;
  };
}>;

export interface IFreespinsAdapter {
  issue(
    data: Freespin,
    player: Player,
    games: FreespinIssueGame[],
  ): Promise<void>;

  cancel(issueId: string, producerName: string): Promise<void>;
}
