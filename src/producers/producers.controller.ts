import {
  Controller,
  Get,
  Query,
  Param,
  ParseUUIDPipe,
  Post,
  HttpCode,
  Body,
  Headers
} from '@nestjs/common';
import { ProducersService } from './producers.service';
import {
  ApiOkResponse,
  ApiTags,
  ApiNotFoundResponse,
} from '@nestjs/swagger';
import { GetProducersListDto } from './dtos/get-producers-list.dto';
import { ProducersListResponse } from './dtos/producers-list.response';

import { GameProducer } from '@prisma/client';
import { Public } from 'src/submodules/sm-play-common';

@Controller('pub/producers')
@Public()
@ApiTags('Producers')
export class ProducersController {
  constructor(private readonly producersService: ProducersService) { }

  @Get('')
  @Public()
  @ApiOkResponse({ type: [ProducersListResponse] })
  async getAll(
    @Query() params: GetProducersListDto,
    @Headers('x-tenant-id') tenantIdHeader?: string
  ) {
    return this.producersService.getAll(params, tenantIdHeader);
  }

  @Get(':id')
  @ApiOkResponse({ description: 'Returns the producer' })
  @ApiNotFoundResponse({ description: 'Producer not found' })
  async getById(
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<GameProducer> {
    return this.producersService.getById(id);
  }

  @Post('by-ids')
  @HttpCode(200)
  @ApiOkResponse({ description: 'Returns producers for the given IDs' })
  async getByIds(@Body('ids') ids: string[]): Promise<GameProducer[]> {
    return this.producersService.getByIds(ids);
  }
}
