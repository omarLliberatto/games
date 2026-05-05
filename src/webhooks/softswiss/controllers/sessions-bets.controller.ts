import {
  Body,
  Controller,
  HttpCode,
  Logger,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiExcludeController, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';

import {
  PlayerBalanceRequest,
  PlayerBalanceResponse,
} from '../types/betwin/player-balance';

import { SoftswissGuard } from '../softswiss.guard';
import { SessionsBetsService } from '../services/sessions-bets.service';
import { getClientDeviceType } from '@common/utils/client-device-type';
import { Public } from 'src/submodules/sm-play-common';

import {
  RollbackBetRequest,
  RollbackBetResponse,
} from '../types/betwin/rollback';
import { FinishRoundRequest } from '../types/betwin/finish';
import { BetWinRequest, BetWinResponse } from '../types/betwin/bet-win';
import { SkipPlayerBlockedGuard } from '@common/decorators/skip-player-blocked-guard.decorator';
import {
  logSoftswissWebhookError,
  logSoftswissWebhookReceived,
  logSoftswissWebhookSuccess,
} from '../utils/webhook-debug-log.util';

@Controller('softswiss')
@ApiTags('Softswiss Hooks')
@Public()
@UseGuards(SoftswissGuard)
@ApiExcludeController()
@SkipPlayerBlockedGuard()
export class SessionsBetsController {
  private readonly logger = new Logger(SessionsBetsController.name);

  constructor(private sessionsBetsService: SessionsBetsService) {}

  @Post('/v2/a8r_casino.Player/Balance')
  @HttpCode(200)
  async playerBalance(
    @Body() body: PlayerBalanceRequest,
    @Req() request: Request,
  ): Promise<PlayerBalanceResponse> {
    const webhook = 'Player/Balance';
    logSoftswissWebhookReceived(this.logger, webhook, request, body);

    try {
      const response = await this.sessionsBetsService.getPlayerBalance(
        body.player_id,
        body.currency,
      );
      logSoftswissWebhookSuccess(this.logger, webhook, response, {
        playerId: body.player_id,
        currency: body.currency,
      });
      return response;
    } catch (error) {
      logSoftswissWebhookError(this.logger, webhook, error, {
        playerId: body.player_id,
        currency: body.currency,
      });
      throw error;
    }
  }

  @Post('v2/a8r_casino.Round/BetWin')
  @HttpCode(200)
  async betWin(
    @Body() body: BetWinRequest,
    @Req() request: Request,
  ): Promise<BetWinResponse> {
    const webhook = 'Round/BetWin';
    const IP = request.ip;

    const clientType = getClientDeviceType(request, 'softswiss.betWinWebhook');
    logSoftswissWebhookReceived(this.logger, webhook, request, body, {
      clientType,
      transactionCount: body.transactions?.length ?? 0,
    });

    try {
      const response = await this.sessionsBetsService.handleBetWin(
        body,
        IP,
        clientType,
      );
      logSoftswissWebhookSuccess(this.logger, webhook, response, {
        clientType,
        playerId: body.player_id,
        roundId: body.round_id,
        sessionPayload: body.session_payload,
      });
      return response;
    } catch (error) {
      logSoftswissWebhookError(this.logger, webhook, error, {
        clientType,
        playerId: body.player_id,
        roundId: body.round_id,
        sessionPayload: body.session_payload,
      });
      throw error;
    }
  }

  @Post('v2/a8r_casino.Round/Rollback')
  @HttpCode(200)
  async rollbackBet(
    @Body() body: RollbackBetRequest,
    @Req() request: Request,
  ): Promise<RollbackBetResponse> {
    const webhook = 'Round/Rollback';
    logSoftswissWebhookReceived(this.logger, webhook, request, body, {
      transactionCount: body.transactions?.length ?? 0,
    });

    try {
      const response = await this.sessionsBetsService.handleRollback(body);
      logSoftswissWebhookSuccess(this.logger, webhook, response, {
        playerId: body.player_id,
        roundId: body.round_id,
        sessionPayload: body.session_payload,
      });
      return response;
    } catch (error) {
      logSoftswissWebhookError(this.logger, webhook, error, {
        playerId: body.player_id,
        roundId: body.round_id,
        sessionPayload: body.session_payload,
      });
      throw error;
    }
  }

  @Post('v2/a8r_casino.Round/Finish')
  @HttpCode(200)
  async finishRound(
    @Body() body: FinishRoundRequest,
    @Req() request: Request,
  ): Promise<{ balance: string }> {
    const webhook = 'Round/Finish';
    logSoftswissWebhookReceived(this.logger, webhook, request, body);

    try {
      const response = await this.sessionsBetsService.handleRoundFinish(body);
      logSoftswissWebhookSuccess(this.logger, webhook, response, {
        playerId: body.player_id,
        roundId: body.round_id,
        sessionPayload: body.session_payload,
      });
      return response;
    } catch (error) {
      logSoftswissWebhookError(this.logger, webhook, error, {
        playerId: body.player_id,
        roundId: body.round_id,
        sessionPayload: body.session_payload,
      });
      throw error;
    }
  }
}
