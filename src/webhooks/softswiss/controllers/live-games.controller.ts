import { Controller, Get } from '@nestjs/common';

import { LiveGamesGrpcService } from '../services/live-games.service';
import { SkipPlayerBlockedGuard } from '@common/decorators/skip-player-blocked-guard.decorator';

@Controller()
@SkipPlayerBlockedGuard()
export class LiveGamesController {
  constructor(private liveGamesService: LiveGamesGrpcService) {}

  @Get('subscribe-games')
  subscribeToGameDetails() {
    console.log('🔌 Subscribing to live game details...');

    this.liveGamesService.subscribeToGameDetails();

    return { message: 'Subscription attempt sent. Check logs.' };
  }
}
