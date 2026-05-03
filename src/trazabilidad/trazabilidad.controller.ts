import {
  Controller,
  Get,
  Logger,
  ParseIntPipe,
  Query,
  DefaultValuePipe,
} from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { SkipPlayerBlockedGuard } from '@common/decorators/skip-player-blocked-guard.decorator';
import { TrazabilidadService } from './trazabilidad.service';
import { RequireAuthorizer } from 'src/submodules/sm-play-common';

@ApiTags('Trazabilidad')
@RequireAuthorizer('USERS')
@Controller('adm/trazabilidad')
@SkipPlayerBlockedGuard()
export class TrazabilidadController {
  private readonly logger = new Logger(TrazabilidadController.name);

  constructor(private readonly trazabilidadService: TrazabilidadService) {}

  @Get('list')
  @ApiOperation({
    summary:
      'Listado paginado de eventos de auditoría locales del microservicio de juegos',
  })
  async list(
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('limit', new DefaultValuePipe(20), ParseIntPipe) limit: number,
    @Query('search') search?: string,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('dmlType') dmlType?: string,
    @Query('tableName') tableName?: string,
  ) {
    return this.trazabilidadService.list({
      page,
      limit,
      search,
      dateFrom: dateFrom ? new Date(dateFrom) : undefined,
      dateTo: dateTo ? new Date(dateTo) : undefined,
      dmlTypes: dmlType ? dmlType.split(',') : undefined,
      tableNames: tableName ? tableName.split(',') : undefined,
    });
  }
}
