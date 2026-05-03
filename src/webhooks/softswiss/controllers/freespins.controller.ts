import {
  Body,
  Controller,
  HttpCode,
  Logger,
  Post,
  UseGuards,
} from '@nestjs/common';

import { ApiExcludeController, ApiTags } from '@nestjs/swagger';
import { SoftswissGuard } from '../softswiss.guard';
import {
  FreespinFinishRequest,
  FreespinFinishResponse,
} from '../types/freespins/freespin-finish';
import { FreespinsService } from '../services/freespins.service';
import { SkipPlayerBlockedGuard } from '@common/decorators/skip-player-blocked-guard.decorator';
import { Public } from 'src/submodules/sm-play-common';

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
  PromoBet(
    @Body() body: FreespinFinishRequest,
  ): Promise<FreespinFinishResponse> {
    return this.freespinsService.handleFreespinFinish(body);
  }

  @Post('/v2/a8r_casino.Freespins/Cancel')
  @HttpCode(200)
  PromoCancel(@Body() body: any) {
    this.logger.debug('[FREESPIN CANCEL BODY]:', JSON.stringify(body));
    return { message: 'Predador de perereca' };
  }
}
