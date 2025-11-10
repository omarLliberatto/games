import {
  Controller,
  Get,
  Query,
  UseGuards,
  Param,
  ParseUUIDPipe,
  Post,
  HttpCode,
  Body,
} from '@nestjs/common';
import { ProducersService } from './producers.service';
import {
  ApiOkResponse,
  ApiBearerAuth,
  ApiTags,
  ApiNotFoundResponse,
} from '@nestjs/swagger';
import { GetProducersListDto } from './dtos/get-producers-list.dto';
import { ProducersListResponse } from './dtos/producers-list.response';

import { JwtGuard } from 'src/auth/guards/jwt-auth.guard';
import { GameProducer } from '@prisma/client';

@Controller('producers')
@ApiTags('Producers')
@UseGuards(JwtGuard)
@ApiBearerAuth()
export class ProducersController {
  constructor(private readonly producersService: ProducersService) {}

  @Get('')
  @ApiOkResponse({ type: [ProducersListResponse] })
  async getAll(@Query() params: GetProducersListDto) {
    return this.producersService.getAll(params);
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
