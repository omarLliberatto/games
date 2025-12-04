import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { GLIReportsRepository } from './gli-reports.repository';

@Injectable()
export class GLIReportsService {
  private readonly logger = new Logger(GLIReportsService.name);

  constructor(private repository: GLIReportsRepository) {}

  /**
   * Cron job que corre todos los días a las 00:01 AM
   * Genera reportes GLI para el día anterior
   */
  @Cron('1 0 * * *', {
    name: 'generate-gli-reports',
    timeZone: 'America/New_York', // Ajusta según tu zona horaria
  })
  async generateDailyReports() {
    const startTime = Date.now();
    this.logger.log('🚀 Iniciando generación de reportes GLI diarios...');

    try {
      // Calcular el día anterior
      const yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 1);
      yesterday.setHours(0, 0, 0, 0);

      await this.generateReportsForDate(yesterday);

      const duration = ((Date.now() - startTime) / 1000).toFixed(2);
      this.logger.log(`✅ Reportes GLI generados exitosamente en ${duration}s`);
    } catch (error) {
      this.logger.error('❌ Error generando reportes GLI diarios', error.stack);
      throw error;
    }
  }

  /**
   * Genera reportes GLI para una fecha específica
   * Puede ser llamado manualmente para reprocesar días anteriores
   */
  async generateReportsForDate(date: Date): Promise<number> {
    this.logger.log(`📊 Generando reportes para: ${date.toISOString()}`);

    // 1. Obtener todos los juegos activos
    const activeGames = await this.repository.getActiveGames();
    this.logger.log(`   Juegos activos encontrados: ${activeGames.length}`);

    let reportsGenerated = 0;
    let reportsSkipped = 0;

    // 2. Para cada juego, calcular las estadísticas del día
    for (const game of activeGames) {
      try {
        // 3. Obtener transacciones del día para este juego
        const stats = await this.repository.getTransactionsByGameAndDate(
          game.id,
          date,
        );

        // GLI Punto (l): Obtener compras no relacionadas con apuestas
        const nonBetPurchases =
          await this.repository.getNonBetPurchasesByGameAndDate(game.id, date);

        // Si no hay actividad, saltear este juego
        if (stats.gamesPlayed === 0 && stats.currencies.length === 0) {
          reportsSkipped++;
          continue;
        }

        // Si no hay currencies, saltear este juego
        const currencies = stats.currencies;
        if (currencies.length === 0) {
          reportsSkipped++;
          continue;
        }

        // 4. Crear un reporte por cada moneda
        for (const currency of currencies) {
          // GLI Punto (b): Construir configuración completa del juego
          const gameConfig = {
            // Identificación
            title: game.title,
            externalId: game.externalId,
            codeName: game.codeName,

            // Categorización
            category: game.category,
            theme: game.theme,
            producerName: game.producerName,
            producer: game.producer?.name,

            // Dispositivos y tipo
            devices: game.devices,
            live: game.live,

            // Configuración de juego (denominaciones, líneas, formas de ganar)
            lines: game.lines,
            ways: game.ways,

            // Características especiales
            hasFreespins: game.hasFreespins,
            hasJackpot: game.hasJackpot,

            // Métricas teóricas
            payout: game.payout ? Number(game.payout) : null,
            volatilityRating: game.volatilityRating,
            hitRate: game.hitRate,

            // Metadatos adicionales del proveedor
            thumbnails: game.thumbnails, // Información adicional del agregador
            producerThumbnails: game.producer?.thumbnails, // Info del productor

            // Fechas relevantes
            releasedAt: game.releasedAt,
            recalledAt: game.recalledAt,
          };

          const reportData = {
            gameId: game.id,
            date: date,
            currency: currency,

            gameCode: game.codeName,
            paytableId: game.externalId,

            rtpTheoretical: Number(game.payout),

            status: game.active ? 'Active' : 'Disabled',

            gameConfig: gameConfig, // GLI Punto (b)
            releasedAt: game.releasedAt, // GLI Punto (c)
            recalledAt: game.recalledAt, // GLI Punto (q)

            gamesPlayed: stats.gamesPlayed,
            totalBetCash: stats.totalBetCash,
            totalWinCash: stats.totalWinCash,
            totalBetPromo: stats.totalBetPromo,
            totalWinPromo: stats.totalWinPromo,
            jackpotWinAmount: stats.jackpotWinAmount,
            jackpotHits: stats.jackpotHits,
            voidedAmount: stats.voidedAmount,
            nonBetPurchases: nonBetPurchases, // GLI Punto (l)
          };

          // 5. Insertar o actualizar el reporte
          await this.repository.upsertGLIReport(reportData);
          reportsGenerated++;
        }

        this.logger.debug(
          `   ✓ ${game.codeName}: ${stats.gamesPlayed} juegos, ${stats.currencies.length} monedas`,
        );
      } catch (error) {
        this.logger.error(
          `   ✗ Error procesando juego ${game.codeName}:`,
          error.message,
        );
        // Continuar con el siguiente juego
      }
    }

    this.logger.log(
      `   📈 Resultados: ${reportsGenerated} reportes generados, ${reportsSkipped} juegos sin actividad`,
    );

    return reportsGenerated;
  }

  /**
   * Obtiene reportes para un rango de fechas
   */
  async getReports(startDate: Date, endDate: Date, gameId?: string) {
    return this.repository.getReportsByDateRange(startDate, endDate, gameId);
  }

  /**
   * Regenera reportes para un rango de fechas
   * Útil para corregir datos históricos
   */
  async regenerateReportsForRange(startDate: Date, endDate: Date) {
    this.logger.log(
      `🔄 Regenerando reportes desde ${startDate.toISOString()} hasta ${endDate.toISOString()}`,
    );

    let totalReports = 0;
    const currentDate = new Date(startDate);

    while (currentDate <= endDate) {
      const reportsGenerated = await this.generateReportsForDate(
        new Date(currentDate),
      );
      totalReports += reportsGenerated;

      // Avanzar al siguiente día
      currentDate.setDate(currentDate.getDate() + 1);
    }

    this.logger.log(`✅ Regeneración completa: ${totalReports} reportes`);
    return totalReports;
  }
}
