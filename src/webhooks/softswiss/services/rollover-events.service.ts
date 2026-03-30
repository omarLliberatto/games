import { Injectable, Logger } from '@nestjs/common';

import { EventPublisherService } from 'src/submodules/sm-play-common/services/event-publisher.service';

import { RolloverEventPayload } from '../types/rollover-event';

const ROLLOVER_EVENT = 'ROLL_OVER';

@Injectable()
export class RolloverEventsService {
  private readonly logger = new Logger(RolloverEventsService.name);

  constructor(private readonly eventPublisher: EventPublisherService) {}

  async publish(payload: RolloverEventPayload) {
    await this.eventPublisher.publish(
      ROLLOVER_EVENT,
      payload.playerId,
      payload,
    );
    this.logger.log(
      `Rollover event published: ${payload.transactionId} (${payload.type})`,
    );
  }
}
