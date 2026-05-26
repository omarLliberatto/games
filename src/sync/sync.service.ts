import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';

import { EventPublisherService } from 'src/submodules/sm-play-common/services/event-publisher.service';
import { SqsEventTypes } from 'src/submodules/sm-play-common/types/sqs-event-types';

import {
  CanonicalGame,
  IGameAggregatorAdapter,
} from './interfaces/adapter.interface';

import { PrismaService } from '@db/prisma/prisma.service';
import { SoftswissAdapter } from './adapters/softswiss.adapter';

const SYSTEM_EVENT_ACTOR_ID = 'SYSTEM';

@Injectable()
export class SyncService {
  private adapters: IGameAggregatorAdapter[];

  constructor(
    private adapter: SoftswissAdapter,
    private prisma: PrismaService,
    private eventPublisher: EventPublisherService,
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
      Logger.log(
        `Obtenidos ${games.length} juegos de ${adapter.aggregatorCode}`,
      );
    }

    const CHUNK_SIZE = 50;
    let processedCount = 0;

    Logger.log(
      `Procesando ${allCanonicalGames.length} juegos en lotes de ${CHUNK_SIZE}...`,
    );

    for (let i = 0; i < allCanonicalGames.length; i += CHUNK_SIZE) {
      const chunk = allCanonicalGames.slice(i, i + CHUNK_SIZE);
      try {
        const eventsToPublish: Array<() => Promise<void>> = [];

        await this.prisma.$transaction(
          async (tx) => {
            for (const game of chunk) {
              const existingGame = await tx.game.findUnique({
                where: {
                  aggregatorId_externalId: {
                    aggregatorId: game.aggregatorId,
                    externalId: game.externalId,
                  },
                },
              });

              const updateData = this.buildGameUpdateData(game);

              if (!existingGame) {
                await tx.game.create({
                  data: {
                    externalId: game.externalId,
                    aggregatorId: game.aggregatorId,
                    producerId: game.producerId,
                    ...updateData,
                  },
                });
                continue;
              }

              const changedAt = new Date().toISOString();
              const activeChanged = existingGame.active !== !!game.active;

              await tx.game.update({
                where: { id: existingGame.id },
                data: updateData,
              });

              if (activeChanged) {
                eventsToPublish.push(() =>
                  this.publishGameActivationEvent({
                    gameId: existingGame.id,
                    externalId: existingGame.externalId,
                    gameName: game.title,
                    previousActive: existingGame.active,
                    currentActive: !!game.active,
                    changedAt,
                  }),
                );
              }
            }
          },
          { timeout: 15000 },
        );

        for (const publishEvent of eventsToPublish) {
          await publishEvent();
        }

        processedCount += chunk.length;
        if (
          processedCount % 500 === 0 ||
          processedCount === allCanonicalGames.length
        ) {
          Logger.log(
            `Sincronizados ${processedCount}/${allCanonicalGames.length} juegos...`,
          );
        }
      } catch (error) {
        Logger.error(
          `❌ Error sincronizando lote de juegos (índice ${i}).`,
          error.stack,
        );
      }
    }

    Logger.log('✅ Proceso de sincronización de juegos completado.');
  }

  private buildGameUpdateData(game: CanonicalGame) {
    return {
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
    };
  }

  private async publishGameActivationEvent(metadata: {
    gameId: string;
    externalId: string;
    gameName: string;
    previousActive: boolean;
    currentActive: boolean;
    changedAt: string;
  }) {
    const eventName = metadata.currentActive
      ? SqsEventTypes.GAME_ACTIVATED
      : SqsEventTypes.GAME_DEACTIVATED;

    const payload = {
      category: 'SYSTEM' as const,
      severity: metadata.currentActive ? ('INFO' as const) : ('WARNING' as const),
      title: metadata.currentActive ? 'Juego activado' : 'Juego desactivado',
      message: metadata.currentActive
        ? 'Un juego fue activado en el catálogo.'
        : 'Un juego fue desactivado en el catálogo.',
      actorId: SYSTEM_EVENT_ACTOR_ID,
      sourceService: 'games-ms' as const,
      metadata,
    };

    await this.eventPublisher.publish(eventName, payload);
  }
}
