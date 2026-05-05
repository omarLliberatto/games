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

import { ApiExcludeController, ApiTags } from '@nestjs/swagger';
import { SoftswissGuard } from '../softswiss.guard';
import {
  FreespinFinishRequest,
  FreespinFinishResponse,
} from '../types/freespins/freespin-finish';
import { FreespinsService } from '../services/freespins.service';
import { SkipPlayerBlockedGuard } from '@common/decorators/skip-player-blocked-guard.decorator';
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
export class FreespinsHooksController {
  private logger = new Logger(FreespinsHooksController.name);

  constructor(private freespinsService: FreespinsService) {}

  @Post('/v2/a8r_casino.Freespins/Finish')
  @HttpCode(200)
  async PromoBet(
    @Body() body: FreespinFinishRequest,
    @Req() request: Request,
  ): Promise<FreespinFinishResponse> {
    const webhook = 'Freespins/Finish';
    logSoftswissWebhookReceived(this.logger, webhook, request, body, {
      issueId: body.issue_id,
      amount: body.amount,
    });

    try {
      const response = await this.freespinsService.handleFreespinFinish(body);
      logSoftswissWebhookSuccess(this.logger, webhook, response, {
        issueId: body.issue_id,
      });
      return response;
    } catch (error) {
      logSoftswissWebhookError(this.logger, webhook, error, {
        issueId: body.issue_id,
      });
      throw error;
    }
  }

  @Post('/v2/a8r_casino.Freespins/Cancel')
  @HttpCode(200)
  PromoCancel(@Body() body: any, @Req() request: Request) {
    const webhook = 'Freespins/Cancel';
    logSoftswissWebhookReceived(this.logger, webhook, request, body, {
      issueId: body?.issue_id,
    });

    const response = { message: 'Predador de perereca' };
    logSoftswissWebhookSuccess(this.logger, webhook, response, {
      issueId: body?.issue_id,
    });
    return response;
  }
}
