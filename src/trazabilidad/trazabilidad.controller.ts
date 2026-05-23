import {
  Controller,
  Get,
  Logger,
  ParseIntPipe,
  Query,
  DefaultValuePipe,
  UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { SkipPlayerBlockedGuard } from '@common/decorators/skip-player-blocked-guard.decorator';
import { TrazabilidadService } from './trazabilidad.service';
import {
  Public,
  RequireAuthorizer,
  RequirePermissions,
} from 'src/submodules/sm-play-common';
import { ApiKeyGuard } from 'src/auth/guards/api-key.guard';

@ApiTags('Trazabilidad')
@RequireAuthorizer('USERS')
@RequirePermissions('VIEW_TRAZABILIDAD')
@Controller('trazabilidad')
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

@ApiTags('Trazabilidad (Internal)')
@Controller('trazabilidad/internal')
@Public()
@UseGuards(ApiKeyGuard)
export class TrazabilidadInternalController {
  constructor(private readonly trazabilidadService: TrazabilidadService) {}

  @Get('list')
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
