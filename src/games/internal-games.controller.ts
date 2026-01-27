import {
  BadRequestException,
  Controller,
  Get,
  Headers,
  Param,
  ParseUUIDPipe,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiHeader,
  ApiOkResponse,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { PrismaService } from '../database/prisma/prisma.service'; // Ajusta la ruta a tu PrismaService
import { ApiKeyGuard } from 'src/auth/guards/api-key.guard';
import { GamesService } from './games.service';
import {
  BonusMetricsQueryDto,
  TimeUnit,
} from './dtos/get-player-bonus-metrics.dto';
import { PlayerBonusMetricsResponseDto } from './dtos/player-bonus-metrics.response';

@Controller('internal/games')
@ApiTags('Games (Internal)')
export class InternalGamesController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly gamesService: GamesService,
  ) {}

  @Get('list')
  async getGamesList(@Query('tenantId') tenantId: string) {
    // Retornamos la info necesaria para el reporte
    return this.prisma.game.findMany({
      // Si el juego es global, quitamos el filtro de tenantId o lo ajustamos según tu lógica
      where: {
        active: true, 
      },
      select: {
        id: true,
        title: true,
        category: true,
        payout: true, // RTP Teórico
        active: true,
        releasedAt: true,
      },
    });
  }

  @Get('players/:playerId/bonus-metrics')
  @UseGuards(ApiKeyGuard)
  @ApiHeader({ name: 'x-internal-secret', required: true })
  @ApiHeader({ name: 'x-tenant-id', required: true })
  @ApiQuery({
    name: 'isLifetime',
    required: false,
    type: Boolean,
    description: 'If true, uses full historical period and ignores duration.',
  })
  @ApiQuery({
    name: 'durationValue',
    required: false,
    type: Number,
    description: 'Amount of time units to look back (e.g. 7).',
  })
  @ApiQuery({
    name: 'durationUnit',
    required: false,
    enum: TimeUnit,
    description: 'Time unit for durationValue.',
  })
  @ApiQuery({
    name: 'currency',
    required: true,
    type: String,
    description: 'Currency for aggregations.',
  })
  @ApiOkResponse({ type: PlayerBonusMetricsResponseDto })
  async getPlayerBonusMetrics(
    @Param('playerId', new ParseUUIDPipe()) playerId: string,
    @Headers('x-tenant-id') tenantId: string,
    @Query() query: BonusMetricsQueryDto,
  ) {
    if (!tenantId) {
      throw new BadRequestException('x-tenant-id header is required');
    }

    if (!query?.currency) {
      throw new BadRequestException('currency query param is required');
    }

    if (!query?.isLifetime) {
      if (!query?.durationUnit || !query?.durationValue) {
        throw new BadRequestException(
          'durationUnit and durationValue are required when isLifetime is false',
        );
      }
    }

    const metrics = await this.gamesService.getPlayerBonusMetrics(
      playerId,
      tenantId,
      query.currency,
      query.isLifetime,
      query.durationValue,
      query.durationUnit,
    );

    return {
      MIN_WAGERED_PERIOD: metrics.totalWagered,
      GGR_POSITIVE_PERIOD: metrics.ggr,
    };
  }
}
