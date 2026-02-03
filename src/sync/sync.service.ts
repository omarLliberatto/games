import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';

import {
  CanonicalGame,
  IGameAggregatorAdapter,
} from './interfaces/adapter.interface';

import { PrismaService } from '@db/prisma/prisma.service';
import { SoftswissAdapter } from './adapters/softswiss.adapter';

@Injectable()
export class SyncService {
  private adapters: IGameAggregatorAdapter[];

  constructor(
    private adapter: SoftswissAdapter,
    private prisma: PrismaService,
  ) {
    this.adapters = [adapter];
    // this.handleCron();
  }

  @Cron(CronExpression.EVERY_2_HOURS)
  async handleCron() {
    Logger.log(
      `Iniciando sincronización para ${this.adapters.length} proveedores...`,
    );

    let allCanonicalGames: CanonicalGame[] = [];

    for (const adapter of this.adapters) {
      const games = await adapter.fetchAndTransformGames();
      allCanonicalGames.push(...games);
      Logger.log(`Obtenidos ${games.length} juegos de ${adapter.aggregatorCode}`);
    }

    try {
      await this.prisma.$transaction(async (tx) => {
        Logger.log(
          `Procesando ${allCanonicalGames.length} juegos dentro de una transacción...`,
        );

        for (const game of allCanonicalGames) {
          await tx.game.upsert({
            where: {
              aggregatorId_externalId: {
                aggregatorId: game.aggregatorId,
                externalId: game.externalId,
              },
            },
            // Datos a actualizar si el juego ya existe
            update: {
              title: game.title,
              codeName: game.codeName,
              producerName: game.producerName,
              category: game.category,
              theme: game.theme,
              devices: game.devices,
              live: game.live,
              payout: game.payout,
              volatilityRating: game.volatilityRating,
              hitRate: game.hitRate,
              hasFreespins: game.hasFreespins,
              hasJackpot: game.hasJackpot,
              lines: game.lines,
              ways: game.ways,
              releasedAt: game.releasedAt,
              recalledAt: game.recalledAt,
              active: !!game.active,
              thumbnails: game.thumbnails,
            },
            // Datos a crear si el juego es nuevo
            create: {
              externalId: game.externalId,
              title: game.title,
              codeName: game.codeName,
              producerName: game.producerName,
              category: game.category,
              theme: game.theme,
              devices: game.devices,
              live: game.live,
              payout: game.payout,
              volatilityRating: game.volatilityRating,
              hitRate: game.hitRate,
              hasFreespins: game.hasFreespins,
              hasJackpot: game.hasJackpot,
              lines: game.lines,
              ways: game.ways,
              releasedAt: game.releasedAt,
              recalledAt: game.recalledAt,
              active: !!game.active,
              aggregatorId: game.aggregatorId,
              producerId: game.producerId,
              thumbnails: game.thumbnails,
            },
          });
        }
      });

      Logger.log(
        '✅ Proceso de sincronización de juegos completado exitosamente.',
      );
    } catch (error) {
      Logger.error(
        '❌ Error durante la transacción de sincronización. Se ha hecho rollback.',
        error.stack,
      );
    }
  }
}
