import {
  BadRequestException,
  Controller,
  Get,
  Param,
  Query,
  UseGuards,
  ValidationPipe,
} from '@nestjs/common';
import { ApiHeader, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsISO4217CurrencyCode,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';
import { SkipPlayerBlockedGuard } from '@common/decorators/skip-player-blocked-guard.decorator';
import { ApiKeyGuard } from 'src/auth/guards/api-key.guard';
import { Public } from 'src/submodules/sm-play-common';

import { GamesDashboardMetric, GamesRepository } from './games.repository';

const GAMES_DASHBOARD_METRICS = [
  'activeGamePlayers',
  'ggr',
  'ggrTotal',
  'ggrReal',
  'ngr',
  'mgn',
  'holdPct',
  'avgBet',
  'totalBet',
  'totalWin',
  'bonusBetAmount',
  'bonusWinAmount',
  'freespinFinishedAmount',
  'mostPlayedGames',
  'worstGgrGames',
  'maxBet',
  'maxPrize',
  'topPlayerRounds',
] as const;

class DashboardBlock1SourceQueryDto {
  @IsOptional()
  @IsString()
  tenantId?: string;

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

  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  currencyBreakdown?: boolean;
}

class DashboardMetricItemsQueryDto extends DashboardBlock1SourceQueryDto {
  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @Transform(({ value }) => (value === undefined ? undefined : Number(value)))
  @IsNumber()
  minAmount?: number;

  @IsOptional()
  @Transform(({ value }) => (value === undefined ? undefined : Number(value)))
  @IsNumber()
  maxAmount?: number;

  @IsOptional()
  @Transform(({ value }) => (value === undefined ? undefined : Number(value)))
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Transform(({ value }) => (value === undefined ? undefined : Number(value)))
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number;

  @IsOptional()
  @IsString()
  sortBy?: string;

  @IsOptional()
  @IsIn(['asc', 'desc'])
  sortOrder?: 'asc' | 'desc';

  @IsOptional()
  @IsString()
  playerIds?: string;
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
  @ApiQuery({ name: 'tenantId', required: true })
  async getBlock1Source(
    @Query('tenantId') tenantId: string,
    @Query(new ValidationPipe({ transform: true, whitelist: true }))
    query: DashboardBlock1SourceQueryDto,
  ) {
    if (!tenantId) {
      throw new BadRequestException('tenantId query parameter is required');
    }

    const { dateFrom, dateTo } = this.parseDateRange(query);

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
  @ApiQuery({ name: 'tenantId', required: true })
  async getBlock2Source(
    @Query('tenantId') tenantId: string,
    @Query(new ValidationPipe({ transform: true, whitelist: true }))
    query: DashboardBlock1SourceQueryDto,
  ) {
    if (!tenantId) {
      throw new BadRequestException('tenantId query parameter is required');
    }

    const { dateFrom, dateTo } = this.parseDateRange(query);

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
  @ApiQuery({ name: 'tenantId', required: true })
  async getBlock3Source(
    @Query('tenantId') tenantId: string,
    @Query(new ValidationPipe({ transform: true, whitelist: true }))
    query: DashboardBlock3SourceQueryDto,
  ) {
    if (!tenantId) {
      throw new BadRequestException('tenantId query parameter is required');
    }

    const { dateFrom, dateTo } = this.parseDateRange(query);

    return this.gamesRepository.getDashboardBlock3Source(
      tenantId,
      dateFrom,
      dateTo,
      Number(query.top ?? 10),
      query.currency,
      query.currencyBreakdown,
    );
  }

  @Get('metrics/:metric/items')
  @ApiOperation({
    summary: 'Listar items de métricas de juegos para dashboard',
  })
  @ApiQuery({ name: 'tenantId', required: true })
  async getMetricItems(
    @Param('metric') metric: string,
    @Query('tenantId') tenantId: string,
    @Query(new ValidationPipe({ transform: true, whitelist: true }))
    query: DashboardMetricItemsQueryDto,
  ) {
    if (!tenantId) {
      throw new BadRequestException('tenantId query parameter is required');
    }

    if (!this.isGamesDashboardMetric(metric)) {
      throw new BadRequestException('Unsupported dashboard games metric');
    }

    const { dateFrom, dateTo } = this.parseDateRange(query);

    return this.gamesRepository.getDashboardMetricItems(
      tenantId,
      metric,
      dateFrom,
      dateTo,
      {
        currency: query.currency,
        search: query.search?.trim() || undefined,
        minAmount: query.minAmount,
        maxAmount: query.maxAmount,
        playerIds: this.parseCsv(query.playerIds),
        page: query.page ?? 1,
        limit: query.limit ?? 25,
        sortBy: query.sortBy,
        sortOrder: query.sortOrder ?? 'desc',
      },
    );
  }

  private parseDateRange(query: DashboardBlock1SourceQueryDto) {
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

    return { dateFrom, dateTo };
  }

  private isGamesDashboardMetric(
    metric: string,
  ): metric is GamesDashboardMetric {
    return GAMES_DASHBOARD_METRICS.includes(metric as GamesDashboardMetric);
  }

  private parseCsv(value?: string) {
    return value
      ?.split(',')
      .map((item) => item.trim())
      .filter(Boolean);
  }
}
