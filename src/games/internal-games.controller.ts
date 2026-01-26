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
import { GetPlayerBonusMetricsDto } from './dtos/get-player-bonus-metrics.dto';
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
  @ApiHeader({ name: 'x-tenant-id', required: true })
  @ApiQuery({
    name: 'periodDays',
    required: false,
    type: Number,
    description: 'Days to look back for wager and GGR. Default is 1.',
  })
  @ApiOkResponse({ type: PlayerBonusMetricsResponseDto })
  async getPlayerBonusMetrics(
    @Param('playerId', new ParseUUIDPipe()) playerId: string,
    @Headers('x-tenant-id') tenantId: string,
    @Query() query: GetPlayerBonusMetricsDto,
  ) {
    if (!tenantId) {
      throw new BadRequestException('x-tenant-id header is required');
    }

    const periodDays = query?.periodDays ?? 1;
    const metrics = await this.gamesService.getPlayerBonusMetrics(
      playerId,
      tenantId,
      periodDays,
    );

    return {
      MIN_WAGERED_PERIOD: metrics.totalWagered,
      GGR_POSITIVE_PERIOD: metrics.ggr,
    };
  }
}
