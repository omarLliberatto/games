import {
  BadRequestException,
  Controller,
  Get,
  Headers,
  Query,
  UnauthorizedException,
  ValidationPipe,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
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
@SkipPlayerBlockedGuard()
@Controller('internal/games/dashboard')
export class DashboardInternalController {
  constructor(
    private readonly gamesRepository: GamesRepository,
    private readonly configService: ConfigService,
  ) {}

  @Get('block-1-source')
  @ApiOperation({
    summary: 'Obtener fuente agregada de juegos para dashboard bloque 1',
  })
  @ApiHeader({ name: 'x-tenant-id', required: true })
  @ApiHeader({ name: 'x-internal-secret', required: true })
  async getBlock1Source(
    @Headers('x-tenant-id') tenantId: string,
    @Headers('x-internal-secret') internalSecret: string,
    @Query(new ValidationPipe({ transform: true, whitelist: true }))
    query: DashboardBlock1SourceQueryDto,
  ) {
    this.assertInternalSecret(internalSecret);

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
  @ApiHeader({ name: 'x-internal-secret', required: true })
  async getBlock2Source(
    @Headers('x-tenant-id') tenantId: string,
    @Headers('x-internal-secret') internalSecret: string,
    @Query(new ValidationPipe({ transform: true, whitelist: true }))
    query: DashboardBlock1SourceQueryDto,
  ) {
    this.assertInternalSecret(internalSecret);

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
  @ApiHeader({ name: 'x-internal-secret', required: true })
  async getBlock3Source(
    @Headers('x-tenant-id') tenantId: string,
    @Headers('x-internal-secret') internalSecret: string,
    @Query(new ValidationPipe({ transform: true, whitelist: true }))
    query: DashboardBlock3SourceQueryDto,
  ) {
    this.assertInternalSecret(internalSecret);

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

  private assertInternalSecret(providedSecret?: string) {
    const expectedSecret = this.configService.get<string>(
      'INTERNAL_API_SECRET',
    );

    if (!expectedSecret || providedSecret !== expectedSecret) {
      throw new UnauthorizedException('Invalid internal secret');
    }
  }
}
