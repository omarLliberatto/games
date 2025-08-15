import {
  BadRequestException,
  Body,
  Controller,
  HttpCode,
  Post,
  UseGuards,
} from '@nestjs/common';

import {
  PlayerBalanceRequest,
  PlayerBalanceResponse,
} from './types/hooks/player-balance';
import { IsPublicApi } from 'src/auth/decorators/public-api.decorator';
import { BetWinRequest, BetWinResponse } from './types/hooks/bet-win';
import { SoftswissGuardGuard } from './guards/softswiss-guard/softswiss-guard.guard';

const mockPlayer = {
  balance: '100.00',
};

@Controller('softswiss')
// @UseGuards(SoftswissGuardGuard)
export class HooksController {
  @IsPublicApi()
  @HttpCode(200)
  @Post('/v2/a8r_casino.Player/Balance')
  playerBalance(@Body() body: PlayerBalanceRequest): PlayerBalanceResponse {
    return mockPlayer;
  }

  @Post('v2/a8r_casino.Round/BetWin')
  @IsPublicApi()
  @HttpCode(200)
  betWin(@Body() body: BetWinRequest): BetWinResponse {
    const transaction = body.transactions[0];

    if (!transaction) throw new BadRequestException('Transaction is empty');

    mockPlayer.balance = (
      parseFloat(mockPlayer.balance) - parseFloat(transaction.amount)
    ).toFixed(2);

    return {
      balance: mockPlayer.balance,
      round_id_casino: '55738cec-d03a-450b-b9a6-76d6cd30bf00',
      transactions: [
        {
          id: transaction.id,
          bonus_amount: transaction.amount,
          id_casino: '8a3382bd-96b5-4f0b-bd83-8d659369178c',
          processed_at: new Date().toISOString(),
        },
      ],
    };
  }
}
