import { Injectable, Logger } from '@nestjs/common';

import { EventPublisherService } from 'src/submodules/sm-play-common/services/event-publisher.service';

const ROUND_FINISHED_EVENT = 'ROUND_FINISHED';

export interface RoundFinishedEventPayload {
  playerId: string;
  tenantId: string;
  roundId: string;
  sessionId: string;
  currency: string;
  gameId: string;
  providerId?: string | null;
  totalBet: number;
  totalWin: number;
  finishedAt: string;
}

@Injectable()
export class RoundFinishedEventsService {
  private readonly logger = new Logger(RoundFinishedEventsService.name);

  constructor(private readonly eventPublisher: EventPublisherService) {}

  async publish(payload: RoundFinishedEventPayload) {
    await this.eventPublisher.publish(
      ROUND_FINISHED_EVENT,
      payload.playerId,
      payload,
    );
    this.logger.log(`Round finished event published: ${payload.roundId}`);
  }
}
