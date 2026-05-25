import {
  BadRequestException,
  Body,
  Controller,
  Get,
  InternalServerErrorException,
  Logger,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
  ValidationPipe,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiHeader, ApiOkResponse, ApiQuery, ApiTags } from '@nestjs/swagger';
import {
  Prisma,
  TransactionStatus,
  SessionTransactionType,
} from '@prisma/client';
import { ApiKeyGuard } from 'src/auth/guards/api-key.guard';
import { SkipPlayerBlockedGuard } from '@common/decorators/skip-player-blocked-guard.decorator';

import { PrismaService } from '../database/prisma/prisma.service'; // Ajusta la ruta a tu PrismaService
import { GamesService } from './games.service';
import {
  BonusMetricsQueryDto,
  TimeUnit,
} from './dtos/get-player-bonus-metrics.dto';
import { PlayerBonusMetricsResponseDto } from './dtos/player-bonus-metrics.response';
import { RolloverMetadataRequestDto } from './dtos/rollover-metadata.dto';
import { GetPlayersTransactionsSummaryDto } from './dtos/get-players-transactions-summary.dto';
import { Public } from 'src/submodules/sm-play-common';

type RegulatoryFreespinRow = {
  finishedAt: Date;
  currency: string;
  amount: number | string | null;
};

type RegulatoryRolloverRow = {
  date: string | null;
  currency: string | null;
  amount: number;
};

@Controller('internal/games')
@ApiTags('Games (Internal)')
@ApiHeader({ name: 'x-internal-secret', required: true })
@Public()
@UseGuards(ApiKeyGuard)
export class InternalGamesController {
  private readonly logger = new Logger(InternalGamesController.name);
  private cutoffWarningLogged = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly gamesService: GamesService,
    private readonly configService: ConfigService,
  ) {}

  @Get('list')
  async getGamesList(@Query('tenantId') _tenantId: string) {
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

  @Get('reports/total-gaming-activity-source')
  async getTotalGamingActivitySource(
    @Query('tenantId') tenantId: string,
    @Query('dateFrom') dateFromValue: string,
    @Query('dateTo') dateToValue: string,
    @Query('timezone') timezone: string,
    @Query('granularity') granularityValue?: string,
    @Query('currency') currencyValue?: string,
  ) {
    if (!tenantId) {
      throw new BadRequestException('tenantId query parameter is required');
    }
    if (!timezone?.trim()) {
      throw new BadRequestException('timezone query parameter is required');
    }

    let dateFrom = new Date(dateFromValue);
    const dateTo = new Date(dateToValue);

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

    const granularity = granularityValue === 'month' ? 'month' : 'day';
    if (granularityValue && !['day', 'month'].includes(granularityValue)) {
      throw new BadRequestException('granularity must be day or month');
    }

    const currency = currencyValue?.trim().toUpperCase();
    if (currency && !/^[A-Z]{3}$/.test(currency)) {
      throw new BadRequestException('currency must be a valid ISO 4217 code');
    }

    const requestedDateFrom = dateFrom;
    const cutoffResult = this.applyCashPromoCutoff(dateFrom, dateTo);
    const effectiveDateFrom = cutoffResult.effectiveDateFrom;
    const allowLegacyAmountFallback = !cutoffResult.cutoff;

    const [transactions, freespins, rolloverRows] = await Promise.all([
      this.prisma.gameSessionTransaction.findMany({
        where: {
          createdAt: {
            gte: effectiveDateFrom,
            lte: dateTo,
          },
          status: TransactionStatus.OK,
          ...(currency ? { currency } : {}),
          session: {
            tenantId,
          },
        },
        select: {
          createdAt: true,
          currency: true,
          betAmount: true,
          betAmountCash: true,
          betAmountPromo: true,
          winAmount: true,
          winAmountCash: true,
          winAmountPromo: true,
          type: true,
          session: {
            select: {
              playerId: true,
            },
          },
        },
        orderBy: {
          createdAt: 'asc',
        },
      }),
      this.fetchRegulatoryFreespins(
        tenantId,
        effectiveDateFrom,
        dateTo,
        currency,
      ),
      this.fetchRegulatoryRolloverRows(
        tenantId,
        effectiveDateFrom,
        dateTo,
        granularity,
        timezone,
        currency,
      ),
    ]);

    const rows = new Map<
      string,
      {
        date: string;
        currency: string;
        totalRealBetAmount: number;
        totalRealBetCount: number;
        totalRealWinAmount: number;
        totalRealWinCount: number;
        totalRealGgr: number;
        totalRolloverConvertedAmount: number;
        totalFreespinAmount: number;
        totalRealNgr: number;
        playerIds: Set<string>;
      }
    >();
    for (const transaction of transactions) {
      const date = this.formatRegulatoryPeriodDate(
        transaction.createdAt,
        timezone,
        granularity,
      );
      const key = `${date}|${transaction.currency}`;
      const current = rows.get(key) ?? {
        date,
        currency: transaction.currency,
        totalRealBetAmount: 0,
        totalRealBetCount: 0,
        totalRealWinAmount: 0,
        totalRealWinCount: 0,
        totalRealGgr: 0,
        totalRolloverConvertedAmount: 0,
        totalFreespinAmount: 0,
        totalRealNgr: 0,
        playerIds: new Set<string>(),
      };
      const betAmount = this.resolveRealAmount(
        transaction.betAmount,
        transaction.betAmountCash,
        transaction.betAmountPromo,
        allowLegacyAmountFallback,
      );
      const winAmount = this.resolveRealAmount(
        transaction.winAmount,
        transaction.winAmountCash,
        transaction.winAmountPromo,
        allowLegacyAmountFallback,
      );

      current.totalRealBetAmount += betAmount;
      current.totalRealWinAmount += winAmount;
      current.totalRealGgr += betAmount - winAmount;

      if (transaction.type === SessionTransactionType.BET && betAmount > 0) {
        current.totalRealBetCount += 1;
      }
      if (transaction.type === SessionTransactionType.WIN && winAmount > 0) {
        current.totalRealWinCount += 1;
      }

      current.playerIds.add(transaction.session.playerId);
      rows.set(key, current);
    }

    for (const freespin of freespins) {
      const date = this.formatRegulatoryPeriodDate(
        freespin.finishedAt,
        timezone,
        granularity,
      );
      const key = `${date}|${freespin.currency}`;
      const current = rows.get(key) ?? {
        date,
        currency: freespin.currency,
        totalRealBetAmount: 0,
        totalRealBetCount: 0,
        totalRealWinAmount: 0,
        totalRealWinCount: 0,
        totalRealGgr: 0,
        totalRolloverConvertedAmount: 0,
        totalFreespinAmount: 0,
        totalRealNgr: 0,
        playerIds: new Set<string>(),
      };

      current.totalFreespinAmount += Number(freespin.amount || 0);
      rows.set(key, current);
    }

    for (const rollover of rolloverRows) {
      if (!rollover.date || !rollover.currency) continue;

      const key = `${rollover.date}|${rollover.currency}`;
      const current = rows.get(key) ?? {
        date: rollover.date,
        currency: rollover.currency,
        totalRealBetAmount: 0,
        totalRealBetCount: 0,
        totalRealWinAmount: 0,
        totalRealWinCount: 0,
        totalRealGgr: 0,
        totalRolloverConvertedAmount: 0,
        totalFreespinAmount: 0,
        totalRealNgr: 0,
        playerIds: new Set<string>(),
      };

      current.totalRolloverConvertedAmount += Number(rollover.amount || 0);
      rows.set(key, current);
    }

    for (const row of rows.values()) {
      row.totalRealNgr =
        row.totalRealGgr -
        row.totalRolloverConvertedAmount -
        row.totalFreespinAmount;
    }

    const warnings: string[] = [];
    if (cutoffResult.clamped && cutoffResult.cutoff) {
      warnings.push(
        `cash/promo data is only available from ${cutoffResult.cutoff.toISOString()}; effective dateFrom was advanced from the requested ${requestedDateFrom.toISOString()}`,
      );
    }

    return {
      tenantId,
      // Preserve the originally requested range so the report consumer can
      // tell when the cutoff trimmed the window; `effective.dateFrom` is what
      // the totals actually cover. `cashPromoCutoff` is null when no cutoff
      // is configured (staging/dev).
      period: {
        requested: {
          dateFrom: requestedDateFrom.toISOString(),
          dateTo: dateTo.toISOString(),
        },
        effective: {
          dateFrom: effectiveDateFrom.toISOString(),
          dateTo: dateTo.toISOString(),
        },
        cashPromoCutoff: cutoffResult.cutoff?.toISOString() ?? null,
      },
      // Legacy top-level fields — kept for backwards compatibility but they
      // now mirror `period.effective`. Prefer the `period` block for new code.
      dateFrom: effectiveDateFrom.toISOString(),
      dateTo: dateTo.toISOString(),
      timezone,
      granularity,
      warnings,
      rows: [...rows.values()]
        .map((row) => ({
          date: row.date,
          currency: row.currency,
          totalRealBetAmount: row.totalRealBetAmount,
          totalRealBetCount: row.totalRealBetCount,
          totalRealWinAmount: row.totalRealWinAmount,
          totalRealWinCount: row.totalRealWinCount,
          totalRealGgr: row.totalRealGgr,
          totalRolloverConvertedAmount: row.totalRolloverConvertedAmount,
          totalFreespinAmount: row.totalFreespinAmount,
          totalRealNgr: row.totalRealNgr,
          totalUniquePlayers: row.playerIds.size,
        }))
        .sort((left, right) => {
          const dateOrder = left.date.localeCompare(right.date);
          return dateOrder || left.currency.localeCompare(right.currency);
        }),
    };
  }

  private resolveRealAmount(
    totalAmount: unknown,
    cashAmount: unknown,
    promoAmount: unknown,
    allowLegacyAmountFallback: boolean,
  ): number {
    const total = Number(totalAmount || 0);
    const cash = Number(cashAmount || 0);
    const promo = Number(promoAmount || 0);

    if (allowLegacyAmountFallback && cash === 0 && promo === 0) {
      return total;
    }

    return cash;
  }

  private applyCashPromoCutoff(
    dateFrom: Date,
    dateTo: Date,
  ): { effectiveDateFrom: Date; cutoff: Date | null; clamped: boolean } {
    const cutoff = this.getCashPromoCutoffDate();

    // No cutoff configured (typical in staging/dev): pass through without
    // clamping. The report still runs but does not protect against silent
    // subreporting of pre-deploy data — that's a prod-only concern.
    if (!cutoff) {
      return { effectiveDateFrom: dateFrom, cutoff: null, clamped: false };
    }

    const clamped = dateFrom.getTime() < cutoff.getTime();
    const effectiveDateFrom = clamped ? cutoff : dateFrom;

    if (effectiveDateFrom.getTime() > dateTo.getTime()) {
      throw new BadRequestException(
        `GLI cash/promo report is available from ${cutoff.toISOString()}; the requested range ends before that date.`,
      );
    }

    return { effectiveDateFrom, cutoff, clamped };
  }

  private getCashPromoCutoffDate(): Date | null {
    const raw = this.configService.get<string>('GLI_CASH_PROMO_CUTOFF_DATE');

    if (!raw) {
      if (!this.cutoffWarningLogged) {
        this.logger.warn(
          'GLI_CASH_PROMO_CUTOFF_DATE is not set; total-gaming-activity reports will not protect against pre-deploy data being reported as zero real GGR. Set this env var in prod.',
        );
        this.cutoffWarningLogged = true;
      }
      return null;
    }

    const date = new Date(raw);
    if (Number.isNaN(date.getTime())) {
      // The value is configured but unparseable — that *is* a config error, so
      // surface it as 500 rather than silently ignoring it.
      throw new InternalServerErrorException(
        'GLI_CASH_PROMO_CUTOFF_DATE is not a valid ISO date',
      );
    }

    return date;
  }

  private async fetchRegulatoryFreespins(
    tenantId: string,
    dateFrom: Date,
    dateTo: Date,
    currency?: string,
  ): Promise<RegulatoryFreespinRow[]> {
    try {
      return await this.prisma.$queryRaw<RegulatoryFreespinRow[]>`
        SELECT
          fs.finished_at AS "finishedAt",
          fs.currency,
          COALESCE(fs.finished_amount, 0)::float AS amount
        FROM freespins fs
        WHERE fs.tenant_id = ${tenantId}::uuid
          AND fs.status = 'FINISHED'::"FreespinStatus"
          AND fs.finished_at >= ${dateFrom}
          AND fs.finished_at <= ${dateTo}
          AND fs.finished_amount IS NOT NULL
          AND fs.payout_wallet_type = 'REAL'::"FreespinPayoutWalletType"
          ${currency ? Prisma.sql`AND fs.currency = ${currency}` : Prisma.empty}
      `;
    } catch (error) {
      this.logger.warn(
        `[RegulatoryReports][freespins] optional source unavailable; continuing with zero freespin totals. ${this.describeOptionalSourceError(error)}`,
      );
      return [];
    }
  }

  private async fetchRegulatoryRolloverRows(
    tenantId: string,
    dateFrom: Date,
    dateTo: Date,
    granularity: 'day' | 'month',
    timezone: string,
    currency?: string,
  ): Promise<RegulatoryRolloverRow[]> {
    try {
      return await this.gamesService.getBonusConversionsPeriodCurrencySummary(
        tenantId,
        dateFrom,
        dateTo,
        granularity,
        timezone,
        currency,
      );
    } catch (error) {
      this.logger.warn(
        `[RegulatoryReports][rollover] optional source unavailable; continuing with zero rollover totals. ${this.describeOptionalSourceError(error)}`,
      );
      return [];
    }
  }

  private describeOptionalSourceError(error: unknown) {
    if (error instanceof Error) {
      return JSON.stringify({
        name: error.name,
        message: error.message,
      });
    }

    return JSON.stringify({ error });
  }

  private formatRegulatoryPeriodDate(
    date: Date,
    timezone: string,
    granularity: 'day' | 'month',
  ): string {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(date);
    const values = Object.fromEntries(
      parts.map((part) => [part.type, part.value]),
    ) as Record<string, string>;

    if (granularity === 'month') {
      return `${values.year}-${values.month}-01`;
    }

    return `${values.year}-${values.month}-${values.day}`;
  }

  // Tickets feed for Optimove `Bets` + `Bets_Details` tables (§4.3 / §4.4).
  //
  // Granularity (CONTEXT.md §14.1):
  //   - 1 PlayerGameSession (with closedAt populated by the sweeper) = 1 Ticket
  //   - 1 GameSessionTransaction = 1 Bets_Details row, with `betType` carrying
  //     the SessionTransactionType ('BET' | 'WIN') so Optimove can distinguish
  //     wagers from winnings.
  //   - `Odds` field is intentionally left empty for casino — per Optimove,
  //     that column is sport-betting only. It will be populated when the
  //     sport-betting vertical integrates (§14.2).
  //   - No jackpot in MVP, so jackpotAmount handling is moot here.
  //
  // Open sessions (closedAt IS NULL) are intentionally excluded — Optimove
  // sees a ticket the first time it closes (Win or Loss). If real-time
  // visibility of Open tickets is ever needed, it belongs in the RTE worker,
  // not the SFTP batch.
  @Get('bets')
  async getBetsPaginated(
    @Query('tenantId') tenantId: string,
    @Query('updatedSince') updatedSince?: string,
    @Query('cursor') cursor?: string,
    @Query('limit') limit?: string,
  ) {
    if (!tenantId) {
      throw new BadRequestException('tenantId query parameter is required');
    }

    const parsedLimit = Math.min(
      Math.max(parseInt(limit ?? '500', 10) || 500, 1),
      1000,
    );

    let updatedSinceDate: Date | undefined;
    if (updatedSince) {
      updatedSinceDate = new Date(updatedSince);
      if (Number.isNaN(updatedSinceDate.getTime())) {
        throw new BadRequestException(
          'updatedSince must be a valid ISO 8601 date',
        );
      }
    }

    let cursorPayload: { closedAt: Date; id: string } | undefined;
    if (cursor) {
      try {
        const decoded = JSON.parse(
          Buffer.from(cursor, 'base64').toString('utf8'),
        );
        cursorPayload = {
          closedAt: new Date(decoded.closedAt),
          id: String(decoded.id),
        };
        if (Number.isNaN(cursorPayload.closedAt.getTime())) {
          throw new Error('invalid closedAt in cursor');
        }
      } catch {
        throw new BadRequestException('invalid cursor');
      }
    }

    const sessions = await this.prisma.playerGameSession.findMany({
      where: {
        tenantId,
        closedAt: {
          not: null,
          ...(updatedSinceDate ? { gte: updatedSinceDate } : {}),
          ...(cursorPayload && !updatedSinceDate
            ? {} /* covered below in OR */
            : {}),
        },
        ...(cursorPayload
          ? {
              OR: [
                { closedAt: { gt: cursorPayload.closedAt } },
                {
                  closedAt: cursorPayload.closedAt,
                  id: { gt: cursorPayload.id },
                },
              ],
            }
          : {}),
      },
      include: {
        game: { select: { live: true } },
        transactions: {
          where: { status: 'OK' },
          select: {
            id: true,
            roundId: true,
            type: true,
            betAmount: true,
            betAmountCash: true,
            betAmountPromo: true,
            winAmount: true,
            winAmountCash: true,
            winAmountPromo: true,
            rollbackId: true,
            updatedAt: true,
          },
        },
      },
      orderBy: [{ closedAt: 'asc' }, { id: 'asc' }],
      take: parsedLimit + 1,
    });

    const hasMore = sessions.length > parsedLimit;
    const sliced = hasMore ? sessions.slice(0, parsedLimit) : sessions;

    const items = sliced.map((sess) => {
      const bets = sess.transactions.filter((t) => t.type === 'BET');
      const wins = sess.transactions.filter((t) => t.type === 'WIN');

      const cashBetAmount = bets.reduce(
        (s, b) => s + b.betAmountCash.toNumber(),
        0,
      );
      const bonusBetAmount = bets.reduce(
        (s, b) => s + b.betAmountPromo.toNumber(),
        0,
      );
      const betAmount = cashBetAmount + bonusBetAmount;
      const winAmount = wins.reduce(
        (s, w) => s + w.winAmountCash.toNumber() + w.winAmountPromo.toNumber(),
        0,
      );
      const hasRollback = sess.transactions.some((t) => t.rollbackId !== null);

      const ticketStatus =
        sess.closedAt === null
          ? 'Open'
          : winAmount > betAmount
            ? 'Win'
            : 'Loss';

      const isLive = sess.game.live;

      // Bets_Details: one row per transaction (BET and WIN). `betType` carries
      // the SessionTransactionType so Optimove can distinguish wagers from
      // winnings. `odds` is left undefined — sport-only field per §14.1.
      const details = sess.transactions.map((t) => ({
        betId: t.id,
        betType: t.type,
        isLive,
      }));

      const txUpdatedAtMs = sess.transactions
        .map((t) => t.updatedAt.getTime())
        .reduce((max, v) => (v > max ? v : max), 0);
      const updatedAtMs = Math.max(
        sess.closedAt?.getTime() ?? 0,
        txUpdatedAtMs,
      );

      return {
        ticketId: sess.id,
        playerId: sess.playerId,
        openDate: sess.createdAt.toISOString(),
        settledDate: sess.closedAt?.toISOString() ?? undefined,
        cashBetAmount: cashBetAmount.toString(),
        bonusBetAmount: bonusBetAmount.toString(),
        betAmount: betAmount.toString(),
        winAmount: winAmount.toString(),
        // Sport-only field per Optimove. Casino sessions emit it empty.
        odds: undefined as number | undefined,
        ticketType: 'Single',
        platform: sess.clientType === 'mobile' ? 'Mobile' : 'Web',
        ticketStatus,
        isLive,
        // No per-transaction free-spin flag in the schema today. Wire when
        // ms-games adds a marker (FreespinGame relation isn't tied at tx level).
        isFree: false,
        cashoutFlag: hasRollback,
        updatedAt: new Date(updatedAtMs).toISOString(),
        details,
      };
    });

    const last = hasMore ? sliced[sliced.length - 1] : null;
    const nextCursor =
      last && last.closedAt
        ? Buffer.from(
            JSON.stringify({
              closedAt: last.closedAt.toISOString(),
              id: last.id,
            }),
          ).toString('base64')
        : null;

    return { items, nextCursor };
  }

  // Daily aggregation feed for Optimove `Games` table (§4.6). Groups
  // game_session_transactions (filtered to status=OK to exclude rolled-back
  // and tombstoned rows) JOIN player_game_sessions by
  // (player_id, game_id, client_type) for the requested UTC day.
  //
  // NGR formula:
  //   NGR = SUM(bet_amount_cash) - SUM(win_amount_cash) - freespin_cost
  //   freespin_cost = SUM(freespins.finished_amount) over finished freespins
  //                   that paid real money,
  //                   whose eligible games include this row's game_id and
  //                   whose finishedAt falls in the day window. The amount
  //                   is the payout from Softswiss `Freespins/Finish`.
  //
  // Attribution caveat: if a finished freespin has multiple eligible games in
  // FreespinGame[] and the player played more than one of them on the same
  // day, the freespin cost is added to EACH matching (player, game) row.
  // This may slightly overstate the cost for multi-game campaigns. The
  // typical case is a single game per freespin, where attribution is exact.
  @Get('daily-aggregation')
  async getGamesDailyAggregation(
    @Query('tenantId') tenantId: string,
    @Query('date') date: string,
    @Query('cursor') cursor?: string,
    @Query('limit') limit?: string,
  ) {
    if (!tenantId) {
      throw new BadRequestException('tenantId query parameter is required');
    }
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      throw new BadRequestException(
        'date query parameter is required and must be YYYY-MM-DD',
      );
    }

    const parsedLimit = Math.min(
      Math.max(parseInt(limit ?? '500', 10) || 500, 1),
      1000,
    );

    let offset = 0;
    if (cursor) {
      try {
        const decoded = JSON.parse(
          Buffer.from(cursor, 'base64').toString('utf8'),
        );
        offset = Math.max(0, parseInt(String(decoded.offset), 10) || 0);
      } catch {
        throw new BadRequestException('invalid cursor');
      }
    }

    // Day window in UTC: [date 00:00:00Z, date+1 00:00:00Z).
    const dayStart = new Date(`${date}T00:00:00.000Z`);
    const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000);

    type AggRow = {
      game_date: string;
      player_id: string;
      game_id: string;
      platform: string;
      currency: string;
      real_bet_amount: string;
      real_win_amount: string;
      bonus_bet_amount: string;
      bonus_win_amount: string;
      freespin_cost: string;
      net_gaming_revenue: string;
      number_of_real_bets: number;
      number_of_bonus_bets: number;
      number_of_real_wins: number;
      number_of_bonus_wins: number;
      number_of_sessions: number;
    };

    // `tx.currency` is added to GROUP BY so each row carries the native ISO
    // 4217 code (Optimove converts on its side). In our model currency is
    // stable per player, so this typically does not multiply rows — it just
    // attaches the code. If a player ever holds multiple wallets, they would
    // produce one row per currency, which Optimove dedups by the composite
    // PK (Game_Date, Player_ID, Game_ID, Platform, Currency).
    const rows = await this.prisma.$queryRaw<AggRow[]>`
      SELECT
        ${date}::text AS game_date,
        sess.player_id AS player_id,
        sess.game_id::text AS game_id,
        sess.client_type::text AS platform,
        tx.currency AS currency,
        COALESCE(SUM(tx.bet_amount_cash), 0)::text AS real_bet_amount,
        COALESCE(SUM(tx.win_amount_cash), 0)::text AS real_win_amount,
        COALESCE(SUM(tx.bet_amount_promo), 0)::text AS bonus_bet_amount,
        COALESCE(SUM(tx.win_amount_promo), 0)::text AS bonus_win_amount,
        COALESCE((
          SELECT SUM(fs.finished_amount)
          FROM freespins fs
          JOIN freespin_games fsg ON fsg.freespin_id = fs.id
          WHERE fs.player_id = sess.player_id
            AND fs.status::text = 'FINISHED'
            AND fs.finished_at >= ${dayStart}::timestamptz
            AND fs.finished_at < ${dayEnd}::timestamptz
            AND fsg.game_id = sess.game_id
            AND fs.finished_amount IS NOT NULL
            AND fs.payout_wallet_type = 'REAL'::"FreespinPayoutWalletType"
        ), 0)::text AS freespin_cost,
        (
          (COALESCE(SUM(tx.bet_amount_cash), 0) - COALESCE(SUM(tx.win_amount_cash), 0))
          - COALESCE((
              SELECT SUM(fs.finished_amount)
              FROM freespins fs
              JOIN freespin_games fsg ON fsg.freespin_id = fs.id
              WHERE fs.player_id = sess.player_id
                AND fs.status::text = 'FINISHED'
                AND fs.finished_at >= ${dayStart}::timestamptz
                AND fs.finished_at < ${dayEnd}::timestamptz
                AND fsg.game_id = sess.game_id
                AND fs.finished_amount IS NOT NULL
                AND fs.payout_wallet_type = 'REAL'::"FreespinPayoutWalletType"
            ), 0)
        )::text AS net_gaming_revenue,
        (COUNT(*) FILTER (WHERE tx.type::text = 'BET' AND tx.bet_amount_cash > 0))::int AS number_of_real_bets,
        (COUNT(*) FILTER (WHERE tx.type::text = 'BET' AND tx.bet_amount_promo > 0))::int AS number_of_bonus_bets,
        (COUNT(*) FILTER (WHERE tx.type::text = 'WIN' AND tx.win_amount_cash > 0))::int AS number_of_real_wins,
        (COUNT(*) FILTER (WHERE tx.type::text = 'WIN' AND tx.win_amount_promo > 0))::int AS number_of_bonus_wins,
        (COUNT(DISTINCT tx.session_id))::int AS number_of_sessions
      FROM game_session_transactions tx
      JOIN player_game_sessions sess ON sess.id = tx.session_id
      WHERE sess.tenant_id = ${tenantId}
        AND tx.created_at >= ${dayStart}::timestamptz
        AND tx.created_at < ${dayEnd}::timestamptz
        AND tx.status::text = 'OK'
      GROUP BY sess.player_id, sess.game_id, sess.client_type, tx.currency
      ORDER BY sess.player_id, sess.game_id, sess.client_type, tx.currency
      OFFSET ${offset}
      LIMIT ${parsedLimit + 1}
    `;

    const hasMore = rows.length > parsedLimit;
    const sliced = hasMore ? rows.slice(0, parsedLimit) : rows;

    const items = sliced.map((r) => ({
      gameDate: r.game_date,
      playerId: r.player_id,
      gameId: r.game_id,
      platform: r.platform === 'mobile' ? 'Mobile' : 'Web',
      currency: r.currency,
      realBetAmount: r.real_bet_amount,
      realWinAmount: r.real_win_amount,
      bonusBetAmount: r.bonus_bet_amount,
      bonusWinAmount: r.bonus_win_amount,
      netGamingRevenue: r.net_gaming_revenue,
      numberOfRealBets: r.number_of_real_bets,
      numberOfBonusBets: r.number_of_bonus_bets,
      numberOfRealWins: r.number_of_real_wins,
      numberOfBonusWins: r.number_of_bonus_wins,
      numberOfSessions: r.number_of_sessions,
    }));

    const nextCursor = hasMore
      ? Buffer.from(JSON.stringify({ offset: offset + parsedLimit })).toString(
          'base64',
        )
      : null;

    return { items, nextCursor };
  }

  // Paginated game catalog feed for downstream integrations (Optimove
  // Game_Types_and_Categories). Cursor-based by id; the Game model has no
  // updatedAt column today, so this returns a full snapshot per run.
  // TODO: add @updatedAt to Game model so we can support updatedSince and stop
  // shipping a full snapshot on every run.
  @Get('catalog')
  async getGamesCatalogPaginated(
    @Query('tenantId') tenantId: string,
    @Query('cursor') cursor?: string,
    @Query('limit') limit?: string,
  ) {
    if (!tenantId) {
      throw new BadRequestException('tenantId query parameter is required');
    }

    const parsedLimit = Math.min(
      Math.max(parseInt(limit ?? '500', 10) || 500, 1),
      1000,
    );

    let cursorId: string | undefined;
    if (cursor) {
      try {
        const decoded = JSON.parse(
          Buffer.from(cursor, 'base64').toString('utf8'),
        );
        cursorId = String(decoded.id);
      } catch {
        throw new BadRequestException('invalid cursor');
      }
    }

    const rows = await this.prisma.game.findMany({
      where: {
        ...(cursorId ? { id: { gt: cursorId } } : {}),
      },
      select: {
        id: true,
        title: true,
        category: true,
        producerName: true,
        active: true,
        releasedAt: true,
      },
      orderBy: { id: 'asc' },
      take: parsedLimit + 1,
    });

    const hasMore = rows.length > parsedLimit;
    const sliced = hasMore ? rows.slice(0, parsedLimit) : rows;

    const items = sliced.map((g) => ({
      gameId: g.id,
      gameName: g.title,
      gameCategory: g.category as unknown as string,
      provider: g.producerName,
      // Game has no updatedAt today. Use releasedAt as a proxy; consumers that
      // need a true Last-Updated should treat this as best-effort.
      updatedAt: g.releasedAt?.toISOString() ?? new Date(0).toISOString(),
    }));

    const last = hasMore ? sliced[sliced.length - 1] : null;
    const nextCursor = last
      ? Buffer.from(JSON.stringify({ id: last.id })).toString('base64')
      : null;

    return { items, nextCursor };
  }

  @Post('rollover-metadata')
  @SkipPlayerBlockedGuard()
  async getRolloverMetadata(@Body() body: RolloverMetadataRequestDto) {
    return this.gamesService.getRolloverMetadata(body);
  }

  @Post('transactions/summary')
  @ApiQuery({ name: 'tenantId', required: true })
  async getTransactionsSummary(
    @Query('tenantId') tenantId: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    body: GetPlayersTransactionsSummaryDto,
  ) {
    if (!tenantId) {
      throw new BadRequestException('tenantId query parameter is required');
    }

    return this.gamesService.getPlayersTransactionsSummary(tenantId, body);
  }

  @Get('players/:playerId/bonus-metrics')
  @ApiQuery({ name: 'tenantId', required: true })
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
    @Query('tenantId') tenantId: string,
    @Query() query: BonusMetricsQueryDto,
  ) {
    if (!tenantId) {
      throw new BadRequestException('tenantId query parameter is required');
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
