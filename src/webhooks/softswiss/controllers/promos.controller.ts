import {
  Body,
  Controller,
  HttpCode,
  Logger,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Request } from 'express';

import { PromoBetRequest } from '../types/promo/promo-bet';
import { PromoWinRequest } from '../types/promo/promo-win';
import {
  PromoPrizeRequest,
  PromoPrizeResponse,
} from '../types/promo/promo-prize';
import { PromoRollbackRequest } from '../types/promo/promo-rollback';
import { PromoBet_Win_RollbackResponse } from '../types/promo/bet-win-rollback-response';

import { ApiExcludeController, ApiTags } from '@nestjs/swagger';
import { SoftswissGuard } from '../softswiss.guard';
import { PromoService } from '../services/promo.service';
import {
  RequireKycLevelOneCheck,
  SkipPlayerBlockedGuard,
  RequirePlayerBlockedCheck,
} from '@common/decorators/skip-player-blocked-guard.decorator';
import { Public } from 'src/submodules/sm-play-common';
import {
  logSoftswissWebhookError,
  logSoftswissWebhookReceived,
  logSoftswissWebhookSuccess,
} from '../utils/webhook-debug-log.util';

@Controller('softswiss')
@Public()
@UseGuards(SoftswissGuard)
@ApiTags('Softswiss Hooks')
@ApiExcludeController()
@SkipPlayerBlockedGuard()
export class PromoController {
  private readonly logger = new Logger(PromoController.name);

  constructor(private promoService: PromoService) {}

  @Post('/v2/a8r_casino.Promo/Bet')
  @HttpCode(200)
  @RequirePlayerBlockedCheck('body')
  @RequireKycLevelOneCheck()
  PromoBet(
    @Body() body: PromoBetRequest,
    @Req() request: Request,
  ): Promise<PromoBet_Win_RollbackResponse> {
    return this.handleWebhook('Promo/Bet', request, body, () =>
      this.promoService.handleBet(body),
    );
  }

  @Post('/v2/a8r_casino.Promo/Win')
  @HttpCode(200)
  @RequirePlayerBlockedCheck('body')
  PromoWin(
    @Body() body: PromoWinRequest,
    @Req() request: Request,
  ): Promise<PromoBet_Win_RollbackResponse> {
    return this.handleWebhook('Promo/Win', request, body, () =>
      this.promoService.handleWin(body),
    );
  }

  @Post('/v2/a8r_casino.Promo/Prize')
  @HttpCode(200)
  PromoPrize(
    @Body() body: PromoPrizeRequest,
    @Req() request: Request,
  ): Promise<PromoPrizeResponse> {
    return this.handleWebhook('Promo/Prize', request, body, () =>
      this.promoService.handlePrize(body),
    );
  }

  @Post('/v2/a8r_casino.Promo/Rollback')
  @HttpCode(200)
  PromoRollback(
    @Body() body: PromoRollbackRequest,
    @Req() request: Request,
  ): Promise<PromoBet_Win_RollbackResponse> {
    return this.handleWebhook('Promo/Rollback', request, body, () =>
      this.promoService.handleRollback(body),
    );
  }

  private async handleWebhook<T>(
    webhook: string,
    request: Request,
    body: unknown,
    handler: () => Promise<T>,
  ) {
    const metadata = this.getPromoLogMetadata(body);
    logSoftswissWebhookReceived(this.logger, webhook, request, body, metadata);

    try {
      const response = await handler();
      logSoftswissWebhookSuccess(this.logger, webhook, response, metadata);
      return response;
    } catch (error) {
      logSoftswissWebhookError(this.logger, webhook, error, metadata);
      throw error;
    }
  }

  private getPromoLogMetadata(body: unknown) {
    const payload = body as Record<string, unknown>;

    return {
      id: payload.id,
      originalId: payload.original_id,
      playerId: payload.player_id,
      currency: payload.currency,
      provider: payload.provider,
      campaignId: payload.campaign_id,
      amount: payload.amount,
    };
  }
}
