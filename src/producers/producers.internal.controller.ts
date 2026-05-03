// [Contenido para games-ms/src/producers/producers.internal.controller.ts]

import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ProducersService } from './producers.service';
import {
  ApiHeader,
  ApiOkResponse,
  ApiTags,
  ApiSecurity,
} from '@nestjs/swagger';
import { ProducersListResponse } from './dtos/producers-list.response';
import { ApiKeyGuard } from 'src/auth/guards/api-key.guard';
import { Public } from 'src/submodules/sm-play-common';

@Controller('internal/producers')
@ApiTags('Producers (Internal)')
@Public()
@UseGuards(ApiKeyGuard)
@ApiHeader({ name: 'x-internal-secret', required: true })
@ApiSecurity('x-internal-secret')
export class ProducersInternalController {
  constructor(private readonly producersService: ProducersService) {}

  @Get('search')
  @ApiOkResponse({ type: [ProducersListResponse] })
  async internalSearch(@Query('term') term: string) {
    // Reutilizamos el servicio existente que ya filtra por 'search'
    // Devolvemos solo id y name para el dropdown
    const producers = await this.producersService.getAll({ search: term });
    return producers.map((p) => ({
      id: p.id,
      name: p.name,
    }));
  }
}
