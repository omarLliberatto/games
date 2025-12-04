import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '@db/prisma/prisma.service';
import { Prisma } from '@prisma/client';

export interface GLIReportData {
  gameId: string;
  date: Date;
  currency: string;

  // Datos del juego
  gameCode: string;
  paytableId: string;
  rtpTheoretical: number;
  status: string;
  gameConfig?: any; // GLI Punto (b) - Configuración completa del juego
  releasedAt?: Date | null; // GLI Punto (c) - Fecha disponible
  recalledAt?: Date | null; // GLI Punto (q) - Fecha de baja

  // Contadores calculados
  gamesPlayed: number;
  totalBetCash: number;
  totalWinCash: number;
  totalBetPromo?: number;
  totalWinPromo?: number;
  jackpotWinAmount?: number;
  jackpotHits?: number;
  voidedAmount: number;
  nonBetPurchases?: number; // GLI Punto (l) - Compras no relacionadas con apuestas
}

@Injectable()
export class GLIReportsRepository {
  private readonly logger = new Logger(GLIReportsRepository.name);

  constructor(private prisma: PrismaService) {}

  /**
   * Obtiene todos los juegos activos con toda su configuración
   */
  async getActiveGames() {
    return this.prisma.game.findMany({
      where: { active: true },
      select: {
        id: true,
        codeName: true,
        externalId: true,
        title: true,
        category: true,
        theme: true,
        devices: true,
        live: true,
        releasedAt: true,
        recalledAt: true,
        payout: true,
        volatilityRating: true,
        hitRate: true,
        hasFreespins: true,
        hasJackpot: true,
        lines: true,
        ways: true,
        active: true,
        thumbnails: true, // JSON con configuración adicional
        producerName: true,
        producer: {
          select: {
            name: true,
            thumbnails: true,
          },
        },
      },
    });
  }

  /**
   * Obtiene las transacciones del día anterior para un juego específico
   */
  async getTransactionsByGameAndDate(
    gameId: string,
    date: Date,
  ): Promise<{
    gamesPlayed: number;
    totalBetCash: number;
    totalWinCash: number;
    totalBetPromo: number;
    totalWinPromo: number;
    jackpotWinAmount: number;
    jackpotHits: number;
    voidedAmount: number;
    currencies: string[];
  }> {
    const startOfDay = new Date(date);
    startOfDay.setHours(0, 0, 0, 0);

    const endOfDay = new Date(date);
    endOfDay.setHours(23, 59, 59, 999);

    // Obtener sesiones del juego en ese día
    const sessions = await this.prisma.playerGameSession.findMany({
      where: {
        gameId,
        createdAt: {
          gte: startOfDay,
          lte: endOfDay,
        },
      },
      select: {
        id: true,
      },
    });

    const sessionIds = sessions.map((s) => s.id);

    this.logger.debug(
      `[GLI-DEBUG] Juego ${gameId.substring(0, 8)}... | Fecha: ${date.toISOString().split('T')[0]} | Sesiones encontradas: ${sessionIds.length}`,
    );

    if (sessionIds.length === 0) {
      return {
        gamesPlayed: 0,
        totalBetCash: 0,
        totalWinCash: 0,
        totalBetPromo: 0,
        totalWinPromo: 0,
        jackpotWinAmount: 0,
        jackpotHits: 0,
        voidedAmount: 0,
        currencies: [],
      };
    }

    // Obtener todas las transacciones de esas sesiones
    const transactions = await this.prisma.gameSessionTransaction.findMany({
      where: {
        sessionId: { in: sessionIds },
      },
      select: {
        id: true,
        type: true,
        betAmount: true,
        winAmount: true,
        betAmountCash: true,
        betAmountPromo: true,
        winAmountCash: true,
        winAmountPromo: true,
        isJackpot: true,
        jackpotAmount: true,
        rollbackId: true,
        status: true,
        currency: true,
      },
    });

    this.logger.debug(
      `[GLI-DEBUG] Transacciones encontradas: ${transactions.length}`,
    );

    // Calcular estadísticas
    const currencies = [...new Set(transactions.map((t) => t.currency))];

    this.logger.debug(
      `[GLI-DEBUG] Currencies detectadas: ${currencies.join(', ') || 'NINGUNA'}`,
    );

    // GLI Punto (e): Juegos jugados - contar BETs únicos
    const gamesPlayed = transactions.filter((t) => t.type === 'BET').length;

    // GLI Punto (f): Total apostado en CASH (sin bonos)
    const totalBetCash = transactions
      .filter((t) => t.type === 'BET' && !t.rollbackId)
      .reduce((sum, t) => sum + Number(t.betAmountCash), 0);

    // GLI Punto (g): Total ganado en CASH (excluir jackpots progresivos según GLI)
    const totalWinCash = transactions
      .filter((t) => t.type === 'WIN' && !t.rollbackId && !t.isJackpot)
      .reduce((sum, t) => sum + Number(t.winAmountCash), 0);

    // GLI Punto (i) y (j): Bonos
    const totalBetPromo = transactions
      .filter((t) => t.type === 'BET' && !t.rollbackId)
      .reduce((sum, t) => sum + Number(t.betAmountPromo), 0);

    const totalWinPromo = transactions
      .filter((t) => t.type === 'WIN' && !t.rollbackId && !t.isJackpot)
      .reduce((sum, t) => sum + Number(t.winAmountPromo), 0);

    // GLI Punto (h): Jackpots progresivos
    const jackpotTransactions = transactions.filter((t) => t.isJackpot);
    const jackpotWinAmount = jackpotTransactions.reduce(
      (sum, t) => sum + Number(t.jackpotAmount || t.winAmount),
      0,
    );
    const jackpotHits = jackpotTransactions.length;

    // GLI Punto (k): Apuestas anuladas (rollbacks)
    const voidedAmount = transactions
      .filter((t) => t.rollbackId !== null || t.status !== 'OK')
      .reduce((sum, t) => sum + Number(t.betAmount), 0);

    const result = {
      gamesPlayed,
      totalBetCash,
      totalWinCash,
      totalBetPromo,
      totalWinPromo,
      jackpotWinAmount,
      jackpotHits,
      voidedAmount,
      currencies,
    };

    this.logger.debug(
      `[GLI-DEBUG] Resultado calculado: ${gamesPlayed} juegos, ${currencies.length} currencies, $${totalBetCash} apostado`,
    );

    return result;
  }

  /**
   * GLI Punto (l): Obtiene compras no relacionadas con apuestas
   * Ejemplos: Bonus Buy, Feature Purchase, etc.
   */
  async getNonBetPurchasesByGameAndDate(
    gameId: string,
    date: Date,
  ): Promise<number> {
    const startOfDay = new Date(date);
    startOfDay.setHours(0, 0, 0, 0);

    const endOfDay = new Date(date);
    endOfDay.setHours(23, 59, 59, 999);

    // Obtener transacciones promo que NO son BET/WIN (ej: compras de features)
    const promoTransactions = await this.prisma.promoTransaction.findMany({
      where: {
        gameId: gameId,
        processedAt: {
          gte: startOfDay,
          lte: endOfDay,
        },
        type: {
          notIn: ['BET', 'WIN'], // Solo PRIZE u otros tipos
        },
        status: 'OK',
        rollbackId: null, // Excluir canceladas
      },
      select: {
        amount: true,
        currency: true,
      },
    });

    // Sumar montos de compras
    const totalPurchases = promoTransactions.reduce(
      (sum, t) => sum + Number(t.amount || 0),
      0,
    );

    this.logger.debug(
      `[GLI-DEBUG] Compras no-apuestas: ${promoTransactions.length} transacciones, $${totalPurchases}`,
    );

    return totalPurchases;
  }

  /**
   * Inserta o actualiza un reporte GLI
   */
  async upsertGLIReport(data: GLIReportData) {
    return this.prisma.gLIGameReport.upsert({
      where: {
        gameId_date_currency: {
          gameId: data.gameId,
          date: data.date,
          currency: data.currency,
        },
      },
      create: {
        gameId: data.gameId,
        date: data.date,
        currency: data.currency,
        gameCode: data.gameCode,
        paytableId: data.paytableId,
        rtpTheoretical: data.rtpTheoretical,
        status: data.status,
        gameConfig: data.gameConfig, // GLI Punto (b)
        releasedAt: data.releasedAt, // GLI Punto (c)
        recalledAt: data.recalledAt, // GLI Punto (q)
        gamesPlayed: data.gamesPlayed,
        totalBetCash: data.totalBetCash,
        totalWinCash: data.totalWinCash,
        totalBetPromo: data.totalBetPromo || 0,
        totalWinPromo: data.totalWinPromo || 0,
        jackpotWinAmount: data.jackpotWinAmount || 0,
        jackpotHits: data.jackpotHits || 0,
        voidedAmount: data.voidedAmount,
        nonBetPurchases: data.nonBetPurchases || 0, // GLI Punto (l)
      },
      update: {
        gamesPlayed: data.gamesPlayed,
        totalBetCash: data.totalBetCash,
        totalWinCash: data.totalWinCash,
        totalBetPromo: data.totalBetPromo || 0,
        totalWinPromo: data.totalWinPromo || 0,
        jackpotWinAmount: data.jackpotWinAmount || 0,
        jackpotHits: data.jackpotHits || 0,
        voidedAmount: data.voidedAmount,
        nonBetPurchases: data.nonBetPurchases || 0, // GLI Punto (l)
        status: data.status,
        gameConfig: data.gameConfig, // GLI Punto (b)
        releasedAt: data.releasedAt, // GLI Punto (c)
        recalledAt: data.recalledAt, // GLI Punto (q)
      },
    });
  }

  /**
   * Obtiene reportes GLI por rango de fechas
   */
  async getReportsByDateRange(startDate: Date, endDate: Date, gameId?: string) {
    return this.prisma.gLIGameReport.findMany({
      where: {
        date: {
          gte: startDate,
          lte: endDate,
        },
        ...(gameId && { gameId }),
      },
      include: {
        game: {
          select: {
            title: true,
            codeName: true,
          },
        },
      },
      orderBy: [{ date: 'desc' }, { gameCode: 'asc' }],
    });
  }
}
