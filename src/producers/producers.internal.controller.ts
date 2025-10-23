// [Contenido para games-ms/src/producers/producers.internal.controller.ts]

import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ProducersService } from './producers.service';
import {
  ApiOkResponse,
  ApiTags,
  ApiSecurity,
} from '@nestjs/swagger';
import { ProducersListResponse } from './dtos/producers-list.response';
import { ApiKeyGuard } from 'src/auth/guards/api-key.guard';

@Controller('producers/internal')
@ApiTags('Producers (Internal)')
@UseGuards(ApiKeyGuard) // <-- Protegido por el Guard global
@ApiSecurity('x-api-key')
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