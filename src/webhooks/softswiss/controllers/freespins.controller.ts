import { Body, Controller, HttpCode, Post, UseGuards } from '@nestjs/common';

import { ApiExcludeController, ApiTags } from '@nestjs/swagger';
import { SoftswissGuard } from '../softswiss.guard';
import { FreespinFinishRequest, FreespinFinishResponse } from '../types/freespins/freespin-finish';
import { FreespinsService } from '../services/freespins.service';

@Controller('softswiss')
@UseGuards(SoftswissGuard)
@ApiTags('Softswiss Hooks')
@ApiExcludeController()
export class FreespinsHooksController {
  constructor(private freespinsService: FreespinsService) {}

  @Post('/v2/a8r_casino.Freespins/Finish')
  @HttpCode(200)
  PromoBet(
    @Body() body: FreespinFinishRequest ,
  ): Promise<FreespinFinishResponse> {
    return this.freespinsService.handleFreespinFinish(body);
  }
}
