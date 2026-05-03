import { Body, Controller, HttpCode, Post, UseGuards } from '@nestjs/common';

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

@Controller('softswiss')
@Public()
@UseGuards(SoftswissGuard)
@ApiTags('Softswiss Hooks')
@ApiExcludeController()
@SkipPlayerBlockedGuard()
export class PromoController {
  constructor(private promoService: PromoService) {}

  @Post('/v2/a8r_casino.Promo/Bet')
  @HttpCode(200)
  @RequirePlayerBlockedCheck('body')
  @RequireKycLevelOneCheck()
  PromoBet(
    @Body() body: PromoBetRequest,
  ): Promise<PromoBet_Win_RollbackResponse> {
    return this.promoService.handleBet(body);
  }

  @Post('/v2/a8r_casino.Promo/Win')
  @HttpCode(200)
  @RequirePlayerBlockedCheck('body')
  PromoWin(
    @Body() body: PromoWinRequest,
  ): Promise<PromoBet_Win_RollbackResponse> {
    return this.promoService.handleWin(body);
  }

  @Post('/v2/a8r_casino.Promo/Prize')
  @HttpCode(200)
  PromoPrize(@Body() body: PromoPrizeRequest): Promise<PromoPrizeResponse> {
    return this.promoService.handlePrize(body);
  }

  @Post('/v2/a8r_casino.Promo/Rollback')
  @HttpCode(200)
  PromoRollback(
    @Body() body: PromoRollbackRequest,
  ): Promise<PromoBet_Win_RollbackResponse> {
    return this.promoService.handleRollback(body);
  }
}
