import { Controller, Get, Logger, UseGuards } from '@nestjs/common';
import { ApiHeader } from '@nestjs/swagger';

import { LiveGamesGrpcService } from '../services/live-games.service';
import { SkipPlayerBlockedGuard } from '@common/decorators/skip-player-blocked-guard.decorator';
import { ApiKeyGuard } from 'src/auth/guards/api-key.guard';
import { Public } from 'src/submodules/sm-play-common';

@Controller('internal/softswiss/live-games')
@Public()
@UseGuards(ApiKeyGuard)
@ApiHeader({ name: 'x-internal-secret', required: true })
@SkipPlayerBlockedGuard()
export class LiveGamesController {
  private readonly logger = new Logger(LiveGamesController.name);

  constructor(private liveGamesService: LiveGamesGrpcService) {}

  @Get('subscribe-games')
  subscribeToGameDetails() {
    this.logger.log('[SOFTSWISS LIVE GAMES] subscribe-games received');

    this.liveGamesService.subscribeToGameDetails();

    this.logger.log('[SOFTSWISS LIVE GAMES] subscribe-games dispatched');

    return { message: 'Subscription attempt sent. Check logs.' };
  }
}
