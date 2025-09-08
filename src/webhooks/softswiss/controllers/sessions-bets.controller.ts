import { Body, Controller, HttpCode, Post, UseGuards } from '@nestjs/common';

import {
  PlayerBalanceRequest,
  PlayerBalanceResponse,
} from '../types/betwin/player-balance';

import { BetWinRequest, BetWinResponse } from '../types/betwin/bet-win';
import { SoftswissGuard } from '../softswiss.guard';
import { SessionsBetsService } from '../services/sessions-bets.service';

import {
  RollbackBetRequest,
  RollbackBetResponse,
} from '../types/betwin/rollback';
import { FinishRoundRequest } from '../types/betwin/finish';
import { ApiTags } from '@nestjs/swagger';

@Controller('softswiss')
@ApiTags('Softswiss Hooks')
@UseGuards(SoftswissGuard)
export class SessionsBetsController {
  constructor(private sessionsBetsService: SessionsBetsService) {}

  @Post('/v2/a8r_casino.Player/Balance')
  @HttpCode(200)
  playerBalance(
    @Body() body: PlayerBalanceRequest,
  ): Promise<PlayerBalanceResponse> {
    return this.sessionsBetsService.getPlayerBalance(body.player_id);
  }

  @Post('v2/a8r_casino.Round/BetWin')
  @HttpCode(200)
  betWin(@Body() body: BetWinRequest): Promise<BetWinResponse> {
    return this.sessionsBetsService.handleBetWin(body);
  }

  @Post('v2/a8r_casino.Round/Rollback')
  @HttpCode(200)
  rollbackBet(@Body() body: RollbackBetRequest): Promise<RollbackBetResponse> {
    return this.sessionsBetsService.handleRollback(body);
  }

  @Post('v2/a8r_casino.Round/Finish')
  @HttpCode(200)
  finishRound(@Body() body: FinishRoundRequest): Promise<{ balance: string }> {
    return this.sessionsBetsService.handleRoundFinish(body);
  }
}
