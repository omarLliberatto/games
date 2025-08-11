import { Body, Controller, HttpCode, Post } from '@nestjs/common';

import {
  PlayerBalanceRequest,
  PlayerBalanceResponse,
} from './types/hooks/player-balance';
import { IsPublicApi } from 'src/auth/decorators/public-api.decorator';

@Controller('softswiss')
export class HooksController {
  @IsPublicApi()
  @HttpCode(200)
  @Post('/v2/a8r_casino.Player/Balance')
  returnBalance(@Body() body: PlayerBalanceRequest): PlayerBalanceResponse {
    return { balance: '100.00' };
  }
}
