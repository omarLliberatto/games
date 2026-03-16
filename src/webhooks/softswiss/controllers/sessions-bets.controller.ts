import {
  Body,
  Controller,
  HttpCode,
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

import {
  RollbackBetRequest,
  RollbackBetResponse,
} from '../types/betwin/rollback';
import { FinishRoundRequest } from '../types/betwin/finish';
import { BetWinRequest, BetWinResponse } from '../types/betwin/bet-win';
import {
  RequireKycLevelOneCheck,
  SkipPlayerBlockedGuard,
  RequirePlayerBlockedCheck,
} from '@common/decorators/skip-player-blocked-guard.decorator';

@Controller('softswiss')
@ApiTags('Softswiss Hooks')
@UseGuards(SoftswissGuard)
@ApiExcludeController()
@SkipPlayerBlockedGuard()
export class SessionsBetsController {
  constructor(private sessionsBetsService: SessionsBetsService) {}

  @Post('/v2/a8r_casino.Player/Balance')
  @HttpCode(200)
  playerBalance(
    @Body() body: PlayerBalanceRequest,
  ): Promise<PlayerBalanceResponse> {
    return this.sessionsBetsService.getPlayerBalance(
      body.player_id,
      body.currency,
    );
  }

  @Post('v2/a8r_casino.Round/BetWin')
  @HttpCode(200)
  @RequirePlayerBlockedCheck('body')
  @RequireKycLevelOneCheck()
  async betWin(
    @Body() body: BetWinRequest,
    @Req() request: Request,
  ): Promise<BetWinResponse> {
    const IP = request.ip;

    const clientType = getClientDeviceType(request, 'softswiss.betWinWebhook');
    const betWinResponse = await this.sessionsBetsService.handleBetWin(
      body,
      IP,
      clientType,
    );
    return betWinResponse;
  }

  @Post('v2/a8r_casino.Round/Rollback')
  @HttpCode(200)
  async rollbackBet(
    @Body() body: RollbackBetRequest,
  ): Promise<RollbackBetResponse> {
    return this.sessionsBetsService
      .handleRollback(body)
      .then((response) => {
        console.log('ROLLBACK RESPONSE', response);
        return response;
      })
      .catch((error) => {
        console.error('ROLLBACK ERROR', error);
        throw error;
      });
  }

  @Post('v2/a8r_casino.Round/Finish')
  @HttpCode(200)
  finishRound(@Body() body: FinishRoundRequest): Promise<{ balance: string }> {
    return this.sessionsBetsService.handleRoundFinish(body);
  }
}
