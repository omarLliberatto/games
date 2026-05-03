import {
  BadRequestException,
  Controller,
  Get,
  Headers,
  Query,
  UseGuards,
  ValidationPipe,
} from '@nestjs/common';
import { ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsDateString,
  IsISO4217CurrencyCode,
  IsIn,
  IsNotEmpty,
  IsOptional,
} from 'class-validator';
import { SkipPlayerBlockedGuard } from '@common/decorators/skip-player-blocked-guard.decorator';
import { ApiKeyGuard } from 'src/auth/guards/api-key.guard';
import { Public } from 'src/submodules/sm-play-common';

import { GamesRepository } from './games.repository';

class DashboardBlock1SourceQueryDto {
  @IsDateString()
  @IsNotEmpty()
  dateFrom: string;

  @IsDateString()
  @IsNotEmpty()
  dateTo: string;

  @IsOptional()
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsISO4217CurrencyCode()
  currency?: string;
}

class DashboardBlock3SourceQueryDto extends DashboardBlock1SourceQueryDto {
  @IsOptional()
  @IsIn(['5', '10', '20'])
  top?: string;
}

@ApiTags('Games (Internal)')
@ApiHeader({ name: 'x-internal-secret', required: true })
@Public()
@UseGuards(ApiKeyGuard)
@SkipPlayerBlockedGuard()
@Controller('internal/games/dashboard')
export class DashboardInternalController {
  constructor(private readonly gamesRepository: GamesRepository) {}

  @Get('block-1-source')
  @ApiOperation({
    summary: 'Obtener fuente agregada de juegos para dashboard bloque 1',
  })
  @ApiHeader({ name: 'x-tenant-id', required: true })
  async getBlock1Source(
    @Headers('x-tenant-id') tenantId: string,
    @Query(new ValidationPipe({ transform: true, whitelist: true }))
    query: DashboardBlock1SourceQueryDto,
  ) {
    if (!tenantId) {
      throw new BadRequestException('x-tenant-id header is required');
    }

    const dateFrom = new Date(query.dateFrom);
    const dateTo = new Date(query.dateTo);

    if (Number.isNaN(dateFrom.getTime()) || Number.isNaN(dateTo.getTime())) {
      throw new BadRequestException(
        'dateFrom and dateTo must be valid ISO dates',
      );
    }

    if (dateFrom.getTime() > dateTo.getTime()) {
      throw new BadRequestException(
        'dateFrom must be before or equal to dateTo',
      );
    }

    return this.gamesRepository.getDashboardBlock1Source(
      tenantId,
      dateFrom,
      dateTo,
      query.currency,
    );
  }

  @Get('block-2-source')
  @ApiOperation({
    summary: 'Obtener fuente financiera de juegos para dashboard bloque 2',
  })
  @ApiHeader({ name: 'x-tenant-id', required: true })
  async getBlock2Source(
    @Headers('x-tenant-id') tenantId: string,
    @Query(new ValidationPipe({ transform: true, whitelist: true }))
    query: DashboardBlock1SourceQueryDto,
  ) {
    if (!tenantId) {
      throw new BadRequestException('x-tenant-id header is required');
    }

    const dateFrom = new Date(query.dateFrom);
    const dateTo = new Date(query.dateTo);

    if (Number.isNaN(dateFrom.getTime()) || Number.isNaN(dateTo.getTime())) {
      throw new BadRequestException(
        'dateFrom and dateTo must be valid ISO dates',
      );
    }

    if (dateFrom.getTime() > dateTo.getTime()) {
      throw new BadRequestException(
        'dateFrom must be before or equal to dateTo',
      );
    }

    return this.gamesRepository.getDashboardBlock2Source(
      tenantId,
      dateFrom,
      dateTo,
      query.currency,
    );
  }

  @Get('block-3-source')
  @ApiOperation({
    summary: 'Obtener rankings y récords de juegos para dashboard bloque 3',
  })
  @ApiHeader({ name: 'x-tenant-id', required: true })
  async getBlock3Source(
    @Headers('x-tenant-id') tenantId: string,
    @Query(new ValidationPipe({ transform: true, whitelist: true }))
    query: DashboardBlock3SourceQueryDto,
  ) {
    if (!tenantId) {
      throw new BadRequestException('x-tenant-id header is required');
    }

    const dateFrom = new Date(query.dateFrom);
    const dateTo = new Date(query.dateTo);

    if (Number.isNaN(dateFrom.getTime()) || Number.isNaN(dateTo.getTime())) {
      throw new BadRequestException(
        'dateFrom and dateTo must be valid ISO dates',
      );
    }

    if (dateFrom.getTime() > dateTo.getTime()) {
      throw new BadRequestException(
        'dateFrom must be before or equal to dateTo',
      );
    }

    return this.gamesRepository.getDashboardBlock3Source(
      tenantId,
      dateFrom,
      dateTo,
      Number(query.top ?? 10),
      query.currency,
    );
  }
}
