import { Controller, Get, Query } from '@nestjs/common';
import { ProducersService } from './producers.service';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { GetProducersListDto } from './dtos/get-producers-list.dto';
import { ProducersListResponse } from './dtos/producers-list.response';

@Controller('producers')
@ApiTags('Producers')
export class ProducersController {
  constructor(private readonly producersService: ProducersService) {}

  @Get('')
  @ApiOkResponse({ type: [ProducersListResponse] })
  async getAll(@Query() params: GetProducersListDto) {
    return this.producersService.getAll(params);
  }
}
