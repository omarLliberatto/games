import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ProducersService } from './producers.service';
import { ApiOkResponse, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { GetProducersListDto } from './dtos/get-producers-list.dto';
import { ProducersListResponse } from './dtos/producers-list.response';

import { ApiKeyGuard } from 'src/auth/guards/api-key.guard';

@Controller('producers')
@ApiTags('Producers')
@UseGuards(ApiKeyGuard)
@ApiSecurity('x-api-key')
export class ProducersController {
  constructor(private readonly producersService: ProducersService) {}

  @Get('')
  @ApiOkResponse({ type: [ProducersListResponse] })
  async getAll(@Query() params: GetProducersListDto) {
    return this.producersService.getAll(params);
  }
}
