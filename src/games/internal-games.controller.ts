import { Controller, Get, Query } from '@nestjs/common';
import { PrismaService } from '../database/prisma/prisma.service'; // Ajusta la ruta a tu PrismaService

@Controller('internal/games')
export class InternalGamesController {
  constructor(private readonly prisma: PrismaService) {}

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
}