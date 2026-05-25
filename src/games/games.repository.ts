import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigType } from '@nestjs/config';
import { config } from 'src/config';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';

import { PrismaService } from '@db/prisma/prisma.service';
import { CreateSessionForUserParams } from './types/create-session-for-user';
import { paginate } from '@common/utils/pagination';
import {
  GameBlockReason,
  GameListDto,
  GameRestrictionType,
} from './dtos/game.response';
import { PaginatedGamesDto } from './dtos/paginated-games.dto';
import { PaginateResult } from '@common/types/pagination.types';
import {
  FreespinStatus,
  GameCategory,
  Prisma,
  SessionTransactionType,
  TransactionStatus,
} from '@prisma/client';
import { GetCategoriesListDto } from './dtos/get-categories-list.dto';
import { CreatePlayerGameRestrictionDto } from './dtos/create-player-game-restriction.dto';
import { CreatePlayerProducerRestrictionDto } from './dtos/create-player-producer-restriction.dto';
import { GeolocationService } from 'src/geolocation/geolocation.service';
import { CreatePlayerFavoriteGameInput } from './dtos/create-player-favorite-game.dto';
import { CreateFeaturedGameDto } from './dtos/create-featured-game.dto copy';
import { GetPlayerTransactionsDto } from './dtos/get-player-transactions.dto';
import { GetPlayerPromoTransactionsDto } from './dtos/get-player-promo-transactions.dto';
import { GetPlayerGameSessionsDto } from './dtos/get-player-game-sessions.dto';
import { GetLastPlayedGamesDto } from './dtos/get-last-played-games.dto';
import { GetPlayersTransactionsSummaryDto } from './dtos/get-players-transactions-summary.dto';
import { RolloverMetadataRequestDto } from './dtos/rollover-metadata.dto';

import { PlayersService } from '@common/services/players.service';
import { type RestrictionDeviceType } from '@common/types/device-type';
import {
  getResponsibleGamingRestriction,
  type ResponsibleGamingRestrictionType,
} from '@common/utils/responsible-gaming-restriction';
import { WalletsInternalService } from '@common/services/wallets-internal.service';
import { computeGamingKpis } from './financial-kpis';

type GameRestrictionSet = {
  allGamesBlocked: boolean;
  restrictedGameIds: string[];
  restrictedProducerIds: string[];
};

type RestrictableGame = {
  id: string;
  producerId?: string | null;
};

type GameBlockMetadata = {
  isBlocked: boolean;
  blockReason?: GameBlockReason;
  restrictionType?: GameRestrictionType;
};

type DashboardGameRankingRow = {
  gameId: string;
  gameName: string;
  provider: string | null;
  rounds: number;
  totalBet: number;
  totalWin: number;
  ggr: number;
  ggrTotal?: number;
  ggrReal?: number;
  bonusBetAmount?: number;
  bonusWinAmount?: number;
  freespinFinishedAmount?: number;
  rolloverConvertedAmount?: number;
  ngr?: number;
  holdPct: number | null;
  margin: number | null;
  avgBet: number | null;
};

type DashboardGameCurrencyRankingRow = DashboardGameRankingRow & {
  currency: string;
};

type DashboardPlayerRoundsRow = {
  playerId: string;
  gameId: string;
  gameName: string;
  provider: string | null;
  rounds: number;
  lastPlayedAt: Date;
};

export type GamesDashboardMetric =
  | 'activeGamePlayers'
  | 'ggr'
  | 'ggrTotal'
  | 'ggrReal'
  | 'ngr'
  | 'mgn'
  | 'holdPct'
  | 'avgBet'
  | 'totalBet'
  | 'totalWin'
  | 'bonusBetAmount'
  | 'bonusWinAmount'
  | 'freespinFinishedAmount'
  | 'mostPlayedGames'
  | 'worstGgrGames'
  | 'maxBet'
  | 'maxPrize'
  | 'topPlayerRounds';

export type GamesDashboardMetricItemsOptions = {
  currency?: string;
  search?: string;
  minAmount?: number;
  maxAmount?: number;
  playerIds?: string[];
  page: number;
  limit: number;
  sortBy?: string;
  sortOrder: 'asc' | 'desc';
};

@Injectable()
export class GamesRepository {
  private logger = new Logger(GamesRepository.name);
  private readonly bonusConversionsCache = new Map<
    string,
    { expiresAt: number; value: Promise<number> }
  >();
  private readonly bonusConversionsCacheTtlMs = 15_000;
  private static readonly ALL_GAMES_BLOCKED_REASON =
    'All games are blocked for this tenant';
  private static readonly GAME_RESTRICTED_REASON =
    'Game is restricted for this tenant';
  private static readonly PRODUCER_RESTRICTED_REASON =
    'Game producer is restricted for this tenant';

  constructor(
    private prisma: PrismaService,
    @Inject(config.KEY) private env: ConfigType<typeof config>,
    private geolocation: GeolocationService,
    private httpService: HttpService,
    private playerResolver: PlayersService,
    private walletsService: WalletsInternalService,
  ) {}

  async getBonusConversionsTotal(
    tenantId: string,
    dateFrom: Date,
    dateTo: Date,
    currency?: string,
  ) {
    const key = [
      tenantId,
      currency ?? '',
      dateFrom.toISOString(),
      dateTo.toISOString(),
    ].join('|');
    const cached = this.bonusConversionsCache.get(key);

    if (cached && cached.expiresAt > Date.now()) {
      return cached.value;
    }

    const value = this.walletsService
      .getBonusConversionsSummary({ tenantId, dateFrom, dateTo, currency })
      .then((summary) => Number(summary.totalAmount || 0))
      .catch((error) => {
        this.bonusConversionsCache.delete(key);
        throw error;
      });

    this.bonusConversionsCache.set(key, {
      expiresAt: Date.now() + this.bonusConversionsCacheTtlMs,
      value,
    });

    return value;
  }

  async getBonusConversionsPeriodCurrencySummary(
    tenantId: string,
    dateFrom: Date,
    dateTo: Date,
    granularity: 'day' | 'month',
    timezone: string,
    currency?: string,
  ) {
    const groupBy: Array<'day' | 'month' | 'currency'> = [
      granularity,
      'currency',
    ];
    const summary = await this.walletsService.getBonusConversionsSummary({
      tenantId,
      dateFrom,
      dateTo,
      currency,
      groupBy,
      timezone,
    });

    return summary.rows ?? [];
  }

  async getDashboardBlock1Source(
    tenantId: string,
    dateFrom: Date,
    dateTo: Date,
    currency?: string,
  ) {
    const whereDate = {
      gte: dateFrom,
      lte: dateTo,
    };

    const [transactions, aggregate] = await this.prisma.$transaction([
      this.prisma.gameSessionTransaction.findMany({
        where: {
          createdAt: whereDate,
          status: TransactionStatus.OK,
          ...(currency ? { currency } : {}),
          session: {
            tenantId,
          },
        },
        select: {
          session: {
            select: {
              playerId: true,
            },
          },
        },
      }),
      this.prisma.gameSessionTransaction.aggregate({
        where: {
          createdAt: whereDate,
          status: TransactionStatus.OK,
          ...(currency ? { currency } : {}),
          session: {
            tenantId,
          },
        },
        _sum: {
          betAmount: true,
          winAmount: true,
        },
      }),
    ]);

    const totalBet = Number(aggregate._sum.betAmount || 0);
    const totalWin = Number(aggregate._sum.winAmount || 0);

    return {
      tenantId,
      dateFrom: dateFrom.toISOString(),
      dateTo: dateTo.toISOString(),
      activePlayerIds: [
        ...new Set(
          transactions
            .map((transaction) => transaction.session?.playerId)
            .filter((playerId): playerId is string => Boolean(playerId)),
        ),
      ],
      totalBet,
      totalWin,
      ggr: totalBet - totalWin,
    };
  }

  async getDashboardBlock2Source(
    tenantId: string,
    dateFrom: Date,
    dateTo: Date,
    currency?: string,
  ) {
    const freespinCurrencyFilter = currency
      ? Prisma.sql`AND fs.currency = ${currency}`
      : Prisma.empty;
    const currencyFilter = currency
      ? Prisma.sql`AND t.currency = ${currency}`
      : Prisma.empty;

    const [[aggregate, freespins, roundsAggregate], rolloverConvertedAmount] =
      await Promise.all([
        this.prisma.$transaction([
          this.prisma.gameSessionTransaction.aggregate({
            where: {
              createdAt: {
                gte: dateFrom,
                lte: dateTo,
              },
              status: TransactionStatus.OK,
              ...(currency ? { currency } : {}),
              session: {
                tenantId,
              },
            },
            _sum: {
              betAmount: true,
              winAmount: true,
              betAmountCash: true,
              betAmountPromo: true,
              winAmountCash: true,
              winAmountPromo: true,
            },
          }),
          this.prisma.$queryRaw<
            Array<{ amount: number | string | null }>
          >(Prisma.sql`
        SELECT COALESCE(SUM(fs.finished_amount), 0)::float AS amount
        FROM freespins fs
        WHERE fs.tenant_id = ${tenantId}::uuid
          AND fs.status = 'FINISHED'::"FreespinStatus"
          AND fs.finished_at >= ${dateFrom}
          AND fs.finished_at <= ${dateTo}
          AND fs.finished_amount IS NOT NULL
          AND fs.payout_wallet_type = 'REAL'::"FreespinPayoutWalletType"
          ${freespinCurrencyFilter}
      `),
          this.prisma.$queryRaw<
            Array<{ globalRounds: number | string | null }>
          >(Prisma.sql`
        SELECT COUNT(DISTINCT t.round_id)::int AS "globalRounds"
        FROM game_session_transactions t
        JOIN player_game_sessions s ON s.id = t.session_id
        WHERE s.tenant_id = ${tenantId}
          AND t.created_at >= ${dateFrom}
          AND t.created_at <= ${dateTo}
          AND t.status = ${TransactionStatus.OK}::"TransactionStatus"
          ${currencyFilter}
      `),
        ]),
        this.getBonusConversionsTotal(tenantId, dateFrom, dateTo, currency),
      ]);

    const totalBet = Number(aggregate._sum.betAmount || 0);
    const totalWin = Number(aggregate._sum.winAmount || 0);
    const ar = Number(aggregate._sum.betAmountCash || 0);
    const ab = Number(aggregate._sum.betAmountPromo || 0);
    const pr = Number(aggregate._sum.winAmountCash || 0);
    const pb = Number(aggregate._sum.winAmountPromo || 0);
    const freespinFinishedAmount = Number(freespins[0]?.amount || 0);
    const globalRounds = Number(roundsAggregate[0]?.globalRounds || 0);
    const { ggrReal, ngr } = computeGamingKpis({
      ar,
      ab,
      pr,
      pb,
      rollover: rolloverConvertedAmount,
      fs: freespinFinishedAmount,
    });
    const ggrTotal = totalBet - totalWin;

    return {
      tenantId,
      dateFrom: dateFrom.toISOString(),
      dateTo: dateTo.toISOString(),
      totalBet,
      totalWin,
      ggr: ggrTotal,
      ggrTotal,
      ggrReal,
      bonusBetAmount: ab,
      bonusWinAmount: pb,
      globalRounds,
      freespinFinishedAmount,
      rolloverConvertedAmount,
      ngr,
    };
  }

  async getDashboardBlock3Source(
    tenantId: string,
    dateFrom: Date,
    dateTo: Date,
    top: number,
    currency?: string,
    currencyBreakdown = false,
  ) {
    const limit = [5, 10, 20].includes(top) ? top : 10;
    const currencyFilter = currency
      ? Prisma.sql`AND t.currency = ${currency}`
      : Prisma.empty;

    if (currencyBreakdown) {
      const freespinCurrencyAggregate =
        this.dashboardFreespinGameCurrencyAggregate(
          tenantId,
          dateFrom,
          dateTo,
          currency,
        );
      const gameCurrencyQuery = Prisma.sql`
        SELECT
          g.id::text as "gameId",
          g.title as "gameName",
          COALESCE(gp.name, g.producer_name) as "provider",
          t.currency as "currency",
          COUNT(DISTINCT t.round_id)::int as "rounds",
          COALESCE(SUM(t.bet_amount), 0)::float as "totalBet",
          COALESCE(SUM(t.win_amount), 0)::float as "totalWin",
          (COALESCE(SUM(t.bet_amount), 0) - COALESCE(SUM(t.win_amount), 0))::float as "ggr",
          (COALESCE(SUM(t.bet_amount), 0) - COALESCE(SUM(t.win_amount), 0))::float as "ggrTotal",
          (COALESCE(SUM(t.bet_amount_cash), 0) - COALESCE(SUM(t.win_amount_cash), 0))::float as "ggrReal",
          COALESCE(SUM(t.bet_amount_promo), 0)::float as "bonusBetAmount",
          COALESCE(SUM(t.win_amount_promo), 0)::float as "bonusWinAmount",
          COALESCE(MAX(fsagg.freespin_finished_amount), 0)::float as "freespinFinishedAmount",
          (
            (COALESCE(SUM(t.bet_amount_cash), 0) - COALESCE(SUM(t.win_amount_cash), 0))
            - COALESCE(MAX(fsagg.freespin_finished_amount), 0)
          )::float as "ngr",
          CASE
            WHEN COALESCE(SUM(t.bet_amount), 0) = 0 THEN NULL
            ELSE ROUND((((COALESCE(SUM(t.bet_amount), 0) - COALESCE(SUM(t.win_amount), 0)) / COALESCE(SUM(t.bet_amount), 0)) * 100)::numeric, 2)::float
          END as "holdPct",
          CASE
            WHEN COALESCE(SUM(t.bet_amount), 0) = 0 THEN NULL
            ELSE ROUND((((COALESCE(SUM(t.bet_amount), 0) - COALESCE(SUM(t.win_amount), 0)) / COALESCE(SUM(t.bet_amount), 0)) * 100)::numeric, 2)::float
          END as "margin",
          CASE
            WHEN COUNT(DISTINCT t.round_id) = 0 THEN NULL
            ELSE ROUND((COALESCE(SUM(t.bet_amount), 0) / COUNT(DISTINCT t.round_id))::numeric, 2)::float
          END as "avgBet"
        FROM game_session_transactions t
        JOIN player_game_sessions s ON s.id = t.session_id
        JOIN games g ON g.id = s.game_id
        LEFT JOIN game_producers gp ON gp.id = g.producer_id
        LEFT JOIN (${freespinCurrencyAggregate}) fsagg
          ON fsagg.game_id = g.id AND fsagg.currency = t.currency
        WHERE s.tenant_id = ${tenantId}
          AND t.created_at >= ${dateFrom}
          AND t.created_at <= ${dateTo}
          AND t.status = ${TransactionStatus.OK}::"TransactionStatus"
          ${currencyFilter}
        GROUP BY g.id, g.title, gp.name, g.producer_name, t.currency
      `;

      const [
        gameCurrencyBreakdown,
        maxBetCandidates,
        maxPrizeCandidates,
        playerRounds,
      ] = await this.prisma.$transaction([
        this.prisma.$queryRaw<DashboardGameCurrencyRankingRow[]>`
            ${gameCurrencyQuery}
          `,
        this.prisma.$queryRaw<
          Array<{
            transactionId: string;
            playerId: string;
            gameId: string;
            gameName: string;
            provider: string | null;
            amount: number;
            currency: string;
            date: Date;
          }>
        >`
            SELECT DISTINCT ON (t.currency)
              t.id::text as "transactionId",
              s.player_id::text as "playerId",
              g.id::text as "gameId",
              g.title as "gameName",
              COALESCE(gp.name, g.producer_name) as "provider",
              t.bet_amount::float as "amount",
              t.currency as "currency",
              t.created_at as "date"
            FROM game_session_transactions t
            JOIN player_game_sessions s ON s.id = t.session_id
            JOIN games g ON g.id = s.game_id
            LEFT JOIN game_producers gp ON gp.id = g.producer_id
            WHERE s.tenant_id = ${tenantId}
              AND t.created_at >= ${dateFrom}
              AND t.created_at <= ${dateTo}
              AND t.status = ${TransactionStatus.OK}::"TransactionStatus"
              AND t.bet_amount > 0
              ${currencyFilter}
            ORDER BY t.currency, t.bet_amount DESC
          `,
        this.prisma.$queryRaw<
          Array<{
            transactionId: string;
            playerId: string;
            gameId: string;
            gameName: string;
            provider: string | null;
            amount: number;
            currency: string;
            date: Date;
          }>
        >`
            SELECT DISTINCT ON (t.currency)
              t.id::text as "transactionId",
              s.player_id::text as "playerId",
              g.id::text as "gameId",
              g.title as "gameName",
              COALESCE(gp.name, g.producer_name) as "provider",
              t.win_amount::float as "amount",
              t.currency as "currency",
              t.created_at as "date"
            FROM game_session_transactions t
            JOIN player_game_sessions s ON s.id = t.session_id
            JOIN games g ON g.id = s.game_id
            LEFT JOIN game_producers gp ON gp.id = g.producer_id
            WHERE s.tenant_id = ${tenantId}
              AND t.created_at >= ${dateFrom}
              AND t.created_at <= ${dateTo}
              AND t.status = ${TransactionStatus.OK}::"TransactionStatus"
              AND t.win_amount > 0
              ${currencyFilter}
            ORDER BY t.currency, t.win_amount DESC
          `,
        this.prisma.$queryRaw<DashboardPlayerRoundsRow[]>`
            SELECT
              s.player_id as "playerId",
              g.id::text as "gameId",
              g.title as "gameName",
              COALESCE(gp.name, g.producer_name) as "provider",
              COUNT(DISTINCT t.round_id)::int as "rounds",
              MAX(t.created_at) as "lastPlayedAt"
            FROM game_session_transactions t
            JOIN player_game_sessions s ON s.id = t.session_id
            JOIN games g ON g.id = s.game_id
            LEFT JOIN game_producers gp ON gp.id = g.producer_id
            WHERE s.tenant_id = ${tenantId}
              AND t.created_at >= ${dateFrom}
              AND t.created_at <= ${dateTo}
              AND t.status = ${TransactionStatus.OK}::"TransactionStatus"
              ${currencyFilter}
            GROUP BY s.player_id, g.id, g.title, gp.name, g.producer_name
            ORDER BY "rounds" DESC
            LIMIT 1
          `,
      ]);

      return {
        tenantId,
        dateFrom: dateFrom.toISOString(),
        dateTo: dateTo.toISOString(),
        top,
        gameCurrencyBreakdown,
        recordCandidates: {
          maxBet: maxBetCandidates.map((record) =>
            this.mapRawAmountRecord(record),
          ),
          maxPrize: maxPrizeCandidates.map((record) =>
            this.mapRawAmountRecord(record),
          ),
        },
        records: {
          maxBet: null,
          maxPrize: null,
          topPlayerRounds: playerRounds[0]
            ? {
                playerId: this.maskPlayerId(playerRounds[0].playerId),
                gameId: playerRounds[0].gameId,
                gameName: playerRounds[0].gameName,
                provider: playerRounds[0].provider,
                rounds: playerRounds[0].rounds,
                date: playerRounds[0].lastPlayedAt.toISOString(),
              }
            : null,
        },
      };
    }

    const freespinAggregate = this.dashboardFreespinGameAggregate(
      tenantId,
      dateFrom,
      dateTo,
      currency,
    );
    const topPlayedQuery = Prisma.sql`
      SELECT
        g.id::text as "gameId",
        g.title as "gameName",
        COALESCE(gp.name, g.producer_name) as "provider",
        COUNT(DISTINCT t.round_id)::int as "rounds",
        COALESCE(SUM(t.bet_amount), 0)::float as "totalBet",
        COALESCE(SUM(t.win_amount), 0)::float as "totalWin",
        (COALESCE(SUM(t.bet_amount), 0) - COALESCE(SUM(t.win_amount), 0))::float as "ggr",
        (COALESCE(SUM(t.bet_amount), 0) - COALESCE(SUM(t.win_amount), 0))::float as "ggrTotal",
        (COALESCE(SUM(t.bet_amount_cash), 0) - COALESCE(SUM(t.win_amount_cash), 0))::float as "ggrReal",
        COALESCE(SUM(t.bet_amount_promo), 0)::float as "bonusBetAmount",
        COALESCE(SUM(t.win_amount_promo), 0)::float as "bonusWinAmount",
        COALESCE(MAX(fsagg.freespin_finished_amount), 0)::float as "freespinFinishedAmount",
        (
          (COALESCE(SUM(t.bet_amount_cash), 0) - COALESCE(SUM(t.win_amount_cash), 0))
          - COALESCE(MAX(fsagg.freespin_finished_amount), 0)
        )::float as "ngr",
        CASE
          WHEN COALESCE(SUM(t.bet_amount), 0) = 0 THEN NULL
          ELSE ROUND((((COALESCE(SUM(t.bet_amount), 0) - COALESCE(SUM(t.win_amount), 0)) / COALESCE(SUM(t.bet_amount), 0)) * 100)::numeric, 2)::float
        END as "holdPct",
        CASE
          WHEN COALESCE(SUM(t.bet_amount), 0) = 0 THEN NULL
          ELSE ROUND((((COALESCE(SUM(t.bet_amount), 0) - COALESCE(SUM(t.win_amount), 0)) / COALESCE(SUM(t.bet_amount), 0)) * 100)::numeric, 2)::float
        END as "margin",
        CASE
          WHEN COUNT(DISTINCT t.round_id) = 0 THEN NULL
          ELSE ROUND((COALESCE(SUM(t.bet_amount), 0) / COUNT(DISTINCT t.round_id))::numeric, 2)::float
        END as "avgBet"
      FROM game_session_transactions t
      JOIN player_game_sessions s ON s.id = t.session_id
      JOIN games g ON g.id = s.game_id
      LEFT JOIN game_producers gp ON gp.id = g.producer_id
      LEFT JOIN (${freespinAggregate}) fsagg ON fsagg.game_id = g.id
      WHERE s.tenant_id = ${tenantId}
        AND t.created_at >= ${dateFrom}
        AND t.created_at <= ${dateTo}
        AND t.status = ${TransactionStatus.OK}::"TransactionStatus"
        ${currencyFilter}
      GROUP BY g.id, g.title, gp.name, g.producer_name
    `;

    const [topPlayed, worstGgr, maxBet, maxPrize, playerRounds] =
      await this.prisma.$transaction([
        this.prisma.$queryRaw<DashboardGameRankingRow[]>`
          ${topPlayedQuery}
          ORDER BY "rounds" DESC, "totalBet" DESC
          LIMIT ${limit}
        `,
        this.prisma.$queryRaw<DashboardGameRankingRow[]>`
          ${topPlayedQuery}
          HAVING COALESCE(SUM(t.bet_amount), 0) > 0 OR COALESCE(SUM(t.win_amount), 0) > 0
          ORDER BY "ggr" ASC, "totalBet" DESC
          LIMIT ${limit}
        `,
        this.prisma.gameSessionTransaction.findFirst({
          where: {
            createdAt: {
              gte: dateFrom,
              lte: dateTo,
            },
            status: TransactionStatus.OK,
            ...(currency ? { currency } : {}),
            betAmount: {
              gt: 0,
            },
            session: {
              tenantId,
            },
          },
          orderBy: {
            betAmount: 'desc',
          },
          select: {
            id: true,
            betAmount: true,
            createdAt: true,
            session: {
              select: {
                playerId: true,
                game: {
                  select: {
                    id: true,
                    title: true,
                    producerName: true,
                    producer: {
                      select: {
                        name: true,
                      },
                    },
                  },
                },
              },
            },
          },
        }),
        this.prisma.gameSessionTransaction.findFirst({
          where: {
            createdAt: {
              gte: dateFrom,
              lte: dateTo,
            },
            status: TransactionStatus.OK,
            ...(currency ? { currency } : {}),
            winAmount: {
              gt: 0,
            },
            session: {
              tenantId,
            },
          },
          orderBy: {
            winAmount: 'desc',
          },
          select: {
            id: true,
            winAmount: true,
            createdAt: true,
            session: {
              select: {
                playerId: true,
                game: {
                  select: {
                    id: true,
                    title: true,
                    producerName: true,
                    producer: {
                      select: {
                        name: true,
                      },
                    },
                  },
                },
              },
            },
          },
        }),
        this.prisma.$queryRaw<DashboardPlayerRoundsRow[]>`
          SELECT
            s.player_id as "playerId",
            g.id::text as "gameId",
            g.title as "gameName",
            COALESCE(gp.name, g.producer_name) as "provider",
            COUNT(DISTINCT t.round_id)::int as "rounds",
            MAX(t.created_at) as "lastPlayedAt"
          FROM game_session_transactions t
          JOIN player_game_sessions s ON s.id = t.session_id
          JOIN games g ON g.id = s.game_id
          LEFT JOIN game_producers gp ON gp.id = g.producer_id
          WHERE s.tenant_id = ${tenantId}
            AND t.created_at >= ${dateFrom}
            AND t.created_at <= ${dateTo}
            AND t.status = ${TransactionStatus.OK}::"TransactionStatus"
            ${currencyFilter}
          GROUP BY s.player_id, g.id, g.title, gp.name, g.producer_name
          ORDER BY "rounds" DESC
          LIMIT 1
        `,
      ]);

    return {
      tenantId,
      dateFrom: dateFrom.toISOString(),
      dateTo: dateTo.toISOString(),
      top,
      mostPlayedGames: topPlayed,
      worstGgrGames: worstGgr,
      records: {
        maxBet: this.mapAmountRecord(maxBet, 'betAmount'),
        maxPrize: this.mapAmountRecord(maxPrize, 'winAmount'),
        topPlayerRounds: playerRounds[0]
          ? {
              playerId: this.maskPlayerId(playerRounds[0].playerId),
              gameId: playerRounds[0].gameId,
              gameName: playerRounds[0].gameName,
              provider: playerRounds[0].provider,
              rounds: playerRounds[0].rounds,
              date: playerRounds[0].lastPlayedAt.toISOString(),
            }
          : null,
      },
    };
  }

  async getDashboardMetricItems(
    tenantId: string,
    metric: GamesDashboardMetric,
    dateFrom: Date,
    dateTo: Date,
    options: GamesDashboardMetricItemsOptions,
  ) {
    switch (metric) {
      case 'activeGamePlayers':
        return this.getActiveGamePlayerItems(
          tenantId,
          dateFrom,
          dateTo,
          options,
        );
      case 'maxBet':
        return this.getGameRecordTransactionItems(
          tenantId,
          dateFrom,
          dateTo,
          options,
          'betAmount',
        );
      case 'maxPrize':
        return this.getGameRecordTransactionItems(
          tenantId,
          dateFrom,
          dateTo,
          options,
          'winAmount',
        );
      case 'topPlayerRounds':
        return this.getTopPlayerRoundsItems(
          tenantId,
          dateFrom,
          dateTo,
          options,
        );
      case 'mostPlayedGames':
      case 'worstGgrGames':
      case 'ggr':
      case 'ggrTotal':
      case 'ggrReal':
      case 'ngr':
      case 'mgn':
      case 'holdPct':
      case 'avgBet':
      case 'totalBet':
      case 'totalWin':
      case 'bonusBetAmount':
      case 'bonusWinAmount':
      case 'freespinFinishedAmount':
        return this.getGameAggregateItems(
          tenantId,
          metric,
          dateFrom,
          dateTo,
          options,
        );
    }
  }

  private async getGameAggregateItems(
    tenantId: string,
    metric: GamesDashboardMetric,
    dateFrom: Date,
    dateTo: Date,
    options: GamesDashboardMetricItemsOptions,
  ) {
    const filters = this.dashboardGameFilters(options);
    const metricExpression = this.gameMetricExpression(metric);
    const amountFilters = this.dashboardAmountFilters(
      options,
      metricExpression,
    );
    const orderBy = this.gameAggregateOrderBy(
      metric,
      options.sortBy,
      options.sortOrder,
    );
    const offset = (options.page - 1) * options.limit;
    const freespinAggregate = this.dashboardFreespinGameAggregate(
      tenantId,
      dateFrom,
      dateTo,
      options.currency,
    );

    const base = Prisma.sql`
      FROM game_session_transactions t
      JOIN player_game_sessions s ON s.id = t.session_id
      JOIN games g ON g.id = s.game_id
      LEFT JOIN game_producers gp ON gp.id = g.producer_id
      LEFT JOIN (${freespinAggregate}) fsagg ON fsagg.game_id = g.id
      WHERE s.tenant_id = ${tenantId}
        AND t.created_at >= ${dateFrom}
        AND t.created_at <= ${dateTo}
        AND t.status = ${TransactionStatus.OK}::"TransactionStatus"
        ${this.dashboardCurrencyFilter(options.currency)}
        ${filters}
      GROUP BY g.id, g.title, gp.name, g.producer_name
      HAVING 1 = 1
        ${amountFilters}
    `;

    const [items, totalRows] = await this.prisma.$transaction([
      this.prisma.$queryRaw<DashboardGameRankingRow[]>(Prisma.sql`
        SELECT
          g.id::text as "gameId",
          g.title as "gameName",
          COALESCE(gp.name, g.producer_name) as "provider",
          COUNT(DISTINCT t.round_id)::int as "rounds",
          COALESCE(SUM(t.bet_amount), 0)::float as "totalBet",
          COALESCE(SUM(t.win_amount), 0)::float as "totalWin",
          (COALESCE(SUM(t.bet_amount), 0) - COALESCE(SUM(t.win_amount), 0))::float as "ggr",
          (COALESCE(SUM(t.bet_amount), 0) - COALESCE(SUM(t.win_amount), 0))::float as "ggrTotal",
          (COALESCE(SUM(t.bet_amount_cash), 0) - COALESCE(SUM(t.win_amount_cash), 0))::float as "ggrReal",
          COALESCE(SUM(t.bet_amount_promo), 0)::float as "bonusBetAmount",
          COALESCE(SUM(t.win_amount_promo), 0)::float as "bonusWinAmount",
          COALESCE(MAX(fsagg.freespin_finished_amount), 0)::float as "freespinFinishedAmount",
          (
            (COALESCE(SUM(t.bet_amount_cash), 0) - COALESCE(SUM(t.win_amount_cash), 0))
            - COALESCE(MAX(fsagg.freespin_finished_amount), 0)
          )::float as "ngr",
          CASE
            WHEN COALESCE(SUM(t.bet_amount), 0) = 0 THEN NULL
            ELSE ROUND((((COALESCE(SUM(t.bet_amount), 0) - COALESCE(SUM(t.win_amount), 0)) / COALESCE(SUM(t.bet_amount), 0)) * 100)::numeric, 2)::float
          END as "holdPct",
          CASE
            WHEN COALESCE(SUM(t.bet_amount), 0) = 0 THEN NULL
            ELSE ROUND((((COALESCE(SUM(t.bet_amount), 0) - COALESCE(SUM(t.win_amount), 0)) / COALESCE(SUM(t.bet_amount), 0)) * 100)::numeric, 2)::float
          END as "margin",
          CASE
            WHEN COUNT(DISTINCT t.round_id) = 0 THEN NULL
            ELSE ROUND((COALESCE(SUM(t.bet_amount), 0) / COUNT(DISTINCT t.round_id))::numeric, 2)::float
          END as "avgBet"
        ${base}
        ${orderBy}
        LIMIT ${options.limit}
        OFFSET ${offset}
      `),
      this.prisma.$queryRaw<Array<{ total: bigint | number }>>(Prisma.sql`
        SELECT COUNT(*)::int AS total
        FROM (
          SELECT g.id
          ${base}
        ) game_rows
      `),
    ]);

    return this.dashboardPaginated(items, totalRows, options);
  }

  private async getGameRecordTransactionItems(
    tenantId: string,
    dateFrom: Date,
    dateTo: Date,
    options: GamesDashboardMetricItemsOptions,
    amountField: 'betAmount' | 'winAmount',
  ) {
    const amountColumn =
      amountField === 'betAmount' ? 't.bet_amount' : 't.win_amount';
    const filters = this.dashboardGameFilters(options);
    const amountFilters = this.dashboardAmountFilters(options, amountColumn);
    const orderBy = this.recordOrderBy(
      options.sortBy,
      options.sortOrder,
      amountColumn,
    );
    const offset = (options.page - 1) * options.limit;

    const base = Prisma.sql`
      FROM game_session_transactions t
      JOIN player_game_sessions s ON s.id = t.session_id
      JOIN games g ON g.id = s.game_id
      LEFT JOIN game_producers gp ON gp.id = g.producer_id
      WHERE s.tenant_id = ${tenantId}
        AND t.created_at >= ${dateFrom}
        AND t.created_at <= ${dateTo}
        AND t.status = ${TransactionStatus.OK}::"TransactionStatus"
        AND ${Prisma.raw(amountColumn)} > 0
        ${this.dashboardCurrencyFilter(options.currency)}
        ${filters}
        ${amountFilters}
    `;

    const [items, totalRows] = await this.prisma.$transaction([
      this.prisma.$queryRaw<
        Array<{
          transactionId: string;
          playerId: string | null;
          gameId: string;
          gameName: string;
          provider: string | null;
          amount: number;
          date: Date;
        }>
      >(Prisma.sql`
        SELECT
          t.id::text as "transactionId",
          s.player_id::text as "playerId",
          g.id::text as "gameId",
          g.title as "gameName",
          COALESCE(gp.name, g.producer_name) as "provider",
          ${Prisma.raw(amountColumn)}::float as amount,
          t.created_at as date
        ${base}
        ${orderBy}
        LIMIT ${options.limit}
        OFFSET ${offset}
      `),
      this.prisma.$queryRaw<Array<{ total: bigint | number }>>(Prisma.sql`
        SELECT COUNT(*)::int AS total
        ${base}
      `),
    ]);

    return this.dashboardPaginated(items, totalRows, options);
  }

  private async getTopPlayerRoundsItems(
    tenantId: string,
    dateFrom: Date,
    dateTo: Date,
    options: GamesDashboardMetricItemsOptions,
  ) {
    const filters = this.dashboardGameFilters(options);
    const orderBy = this.playerRoundsOrderBy(options.sortBy, options.sortOrder);
    const offset = (options.page - 1) * options.limit;

    const base = Prisma.sql`
      FROM game_session_transactions t
      JOIN player_game_sessions s ON s.id = t.session_id
      JOIN games g ON g.id = s.game_id
      LEFT JOIN game_producers gp ON gp.id = g.producer_id
      WHERE s.tenant_id = ${tenantId}
        AND t.created_at >= ${dateFrom}
        AND t.created_at <= ${dateTo}
        AND t.status = ${TransactionStatus.OK}::"TransactionStatus"
        ${this.dashboardCurrencyFilter(options.currency)}
        ${filters}
      GROUP BY s.player_id, g.id, g.title, gp.name, g.producer_name
    `;

    const [items, totalRows] = await this.prisma.$transaction([
      this.prisma.$queryRaw<DashboardPlayerRoundsRow[]>(Prisma.sql`
        SELECT
          s.player_id::text as "playerId",
          g.id::text as "gameId",
          g.title as "gameName",
          COALESCE(gp.name, g.producer_name) as "provider",
          COUNT(DISTINCT t.round_id)::int as "rounds",
          MAX(t.created_at) as "lastPlayedAt"
        ${base}
        ${orderBy}
        LIMIT ${options.limit}
        OFFSET ${offset}
      `),
      this.prisma.$queryRaw<Array<{ total: bigint | number }>>(Prisma.sql`
        SELECT COUNT(*)::int AS total
        FROM (
          SELECT s.player_id, g.id
          ${base}
        ) player_rounds
      `),
    ]);

    return this.dashboardPaginated(items, totalRows, options);
  }

  private async getActiveGamePlayerItems(
    tenantId: string,
    dateFrom: Date,
    dateTo: Date,
    options: GamesDashboardMetricItemsOptions,
  ) {
    const filters = this.dashboardPlayerFilters(options);
    const orderBy = this.activePlayerOrderBy(options.sortBy, options.sortOrder);
    const offset = (options.page - 1) * options.limit;

    const base = Prisma.sql`
      FROM game_session_transactions t
      JOIN player_game_sessions s ON s.id = t.session_id
      WHERE s.tenant_id = ${tenantId}
        AND t.created_at >= ${dateFrom}
        AND t.created_at <= ${dateTo}
        AND t.status = ${TransactionStatus.OK}::"TransactionStatus"
        ${this.dashboardCurrencyFilter(options.currency)}
        ${filters}
      GROUP BY s.player_id
    `;

    const [items, totalRows] = await this.prisma.$transaction([
      this.prisma.$queryRaw<
        Array<{
          playerId: string;
          rounds: number;
          totalBet: number;
          totalWin: number;
          ggr: number;
          lastPlayedAt: Date;
        }>
      >(Prisma.sql`
        SELECT
          s.player_id::text as "playerId",
          COUNT(DISTINCT t.round_id)::int as "rounds",
          COALESCE(SUM(t.bet_amount), 0)::float as "totalBet",
          COALESCE(SUM(t.win_amount), 0)::float as "totalWin",
          (COALESCE(SUM(t.bet_amount), 0) - COALESCE(SUM(t.win_amount), 0))::float as "ggr",
          MAX(t.created_at) as "lastPlayedAt"
        ${base}
        ${orderBy}
        LIMIT ${options.limit}
        OFFSET ${offset}
      `),
      this.prisma.$queryRaw<Array<{ total: bigint | number }>>(Prisma.sql`
        SELECT COUNT(*)::int AS total
        FROM (
          SELECT s.player_id
          ${base}
        ) active_players
      `),
    ]);

    return this.dashboardPaginated(items, totalRows, options);
  }

  private dashboardGameFilters(options: GamesDashboardMetricItemsOptions) {
    const search = options.search?.trim();
    const searchFilter = search
      ? Prisma.sql`AND (
          LOWER(g.title) LIKE ${`%${search.toLowerCase()}%`}
          OR LOWER(COALESCE(gp.name, g.producer_name, '')) LIKE ${`%${search.toLowerCase()}%`}
          OR LOWER(s.player_id::text) LIKE ${`%${search.toLowerCase()}%`}
          ${this.dashboardPlayerIdsOr(options.playerIds)}
        )`
      : this.dashboardPlayerIdsAnd(options.playerIds);

    return searchFilter;
  }

  private dashboardPlayerFilters(options: GamesDashboardMetricItemsOptions) {
    const search = options.search?.trim();
    if (search) {
      return Prisma.sql`AND (
        LOWER(s.player_id::text) LIKE ${`%${search.toLowerCase()}%`}
        ${this.dashboardPlayerIdsOr(options.playerIds)}
      )`;
    }

    return this.dashboardPlayerIdsAnd(options.playerIds);
  }

  private dashboardPlayerIdsOr(playerIds?: string[]) {
    if (!playerIds?.length) return Prisma.empty;
    return Prisma.sql`OR s.player_id::text IN (${Prisma.join(playerIds)})`;
  }

  private dashboardPlayerIdsAnd(playerIds?: string[]) {
    if (!playerIds?.length) return Prisma.empty;
    return Prisma.sql`AND s.player_id::text IN (${Prisma.join(playerIds)})`;
  }

  private dashboardCurrencyFilter(currency?: string) {
    return currency ? Prisma.sql`AND t.currency = ${currency}` : Prisma.empty;
  }

  private dashboardAmountFilters(
    options: GamesDashboardMetricItemsOptions,
    expression: string | Prisma.Sql,
  ) {
    const filters: Prisma.Sql[] = [];
    const column =
      typeof expression === 'string' ? Prisma.raw(expression) : expression;

    if (options.minAmount !== undefined) {
      filters.push(Prisma.sql`AND ${column} >= ${options.minAmount}`);
    }

    if (options.maxAmount !== undefined) {
      filters.push(Prisma.sql`AND ${column} <= ${options.maxAmount}`);
    }

    return filters.length ? Prisma.join(filters, ' ') : Prisma.empty;
  }

  private gameMetricExpression(metric: GamesDashboardMetric) {
    const expressions: Record<string, string | Prisma.Sql> = {
      totalBet: 'COALESCE(SUM(t.bet_amount), 0)',
      totalWin: 'COALESCE(SUM(t.win_amount), 0)',
      ggr: '(COALESCE(SUM(t.bet_amount), 0) - COALESCE(SUM(t.win_amount), 0))',
      ggrTotal:
        '((COALESCE(SUM(t.bet_amount_cash), 0) + COALESCE(SUM(t.bet_amount_promo), 0)) - (COALESCE(SUM(t.win_amount_cash), 0) + COALESCE(SUM(t.win_amount_promo), 0)))',
      ggrReal:
        '(COALESCE(SUM(t.bet_amount_cash), 0) - COALESCE(SUM(t.win_amount_cash), 0))',
      bonusBetAmount: 'COALESCE(SUM(t.bet_amount_promo), 0)',
      bonusWinAmount: 'COALESCE(SUM(t.win_amount_promo), 0)',
      freespinFinishedAmount:
        'COALESCE(MAX(fsagg.freespin_finished_amount), 0)',
      ngr: Prisma.sql`(
        (COALESCE(SUM(t.bet_amount_cash), 0) - COALESCE(SUM(t.win_amount_cash), 0))
        - COALESCE(MAX(fsagg.freespin_finished_amount), 0)
      )`,
      mgn: `CASE
        WHEN COALESCE(SUM(t.bet_amount), 0) = 0 THEN 0
        ELSE (((COALESCE(SUM(t.bet_amount), 0) - COALESCE(SUM(t.win_amount), 0)) / COALESCE(SUM(t.bet_amount), 0)) * 100)
      END`,
      holdPct: `CASE
        WHEN COALESCE(SUM(t.bet_amount), 0) = 0 THEN NULL
        ELSE (((COALESCE(SUM(t.bet_amount), 0) - COALESCE(SUM(t.win_amount), 0)) / COALESCE(SUM(t.bet_amount), 0)) * 100)
      END`,
      avgBet: `CASE
        WHEN COUNT(DISTINCT t.round_id) = 0 THEN NULL
        ELSE (COALESCE(SUM(t.bet_amount), 0) / COUNT(DISTINCT t.round_id))
      END`,
      mostPlayedGames: 'COUNT(DISTINCT t.round_id)',
      worstGgrGames:
        '(COALESCE(SUM(t.bet_amount), 0) - COALESCE(SUM(t.win_amount), 0))',
    };

    return expressions[metric] ?? expressions.ggr;
  }

  private gameAggregateOrderBy(
    metric: GamesDashboardMetric,
    sortBy: string | undefined,
    sortOrder: 'asc' | 'desc',
  ) {
    const columns: Record<string, string> = {
      gameName: '"gameName"',
      provider: '"provider"',
      rounds: '"rounds"',
      totalBet: '"totalBet"',
      totalWin: '"totalWin"',
      ggr: '"ggr"',
      ggrTotal: '"ggrTotal"',
      ggrReal: '"ggrReal"',
      bonusBetAmount: '"bonusBetAmount"',
      bonusWinAmount: '"bonusWinAmount"',
      freespinFinishedAmount: '"freespinFinishedAmount"',
      ngr: '"ngr"',
      holdPct: '"holdPct"',
      margin: '"margin"',
      avgBet: '"avgBet"',
    };

    if (sortBy && columns[sortBy]) {
      return this.dashboardOrderBy(columns[sortBy], sortOrder);
    }

    if (metric === 'mostPlayedGames') {
      return Prisma.sql`ORDER BY "rounds" DESC, "totalBet" DESC`;
    }

    if (metric === 'worstGgrGames') {
      return Prisma.sql`ORDER BY "ggr" ASC, "totalBet" DESC`;
    }

    return this.dashboardOrderBy(columns[metric] ?? '"ggr"', sortOrder);
  }

  private dashboardFreespinGameAggregate(
    tenantId: string,
    dateFrom: Date,
    dateTo: Date,
    currency?: string,
  ) {
    const currencyFilter = currency
      ? Prisma.sql`AND fs.currency = ${currency}`
      : Prisma.empty;

    return Prisma.sql`
      SELECT
        fsg.game_id,
        COALESCE(SUM(fs.finished_amount), 0)::float AS freespin_finished_amount
      FROM freespins fs
      JOIN freespin_games fsg ON fsg.freespin_id = fs.id
      WHERE fs.tenant_id = ${tenantId}::uuid
        AND fs.status = 'FINISHED'::"FreespinStatus"
        AND fs.finished_at >= ${dateFrom}
        AND fs.finished_at <= ${dateTo}
        AND fs.finished_amount IS NOT NULL
        AND fs.payout_wallet_type = 'REAL'::"FreespinPayoutWalletType"
        ${currencyFilter}
      GROUP BY fsg.game_id
    `;
  }

  private dashboardFreespinGameCurrencyAggregate(
    tenantId: string,
    dateFrom: Date,
    dateTo: Date,
    currency?: string,
  ) {
    const currencyFilter = currency
      ? Prisma.sql`AND fs.currency = ${currency}`
      : Prisma.empty;

    return Prisma.sql`
      SELECT
        fsg.game_id,
        fs.currency,
        COALESCE(SUM(fs.finished_amount), 0)::float AS freespin_finished_amount
      FROM freespins fs
      JOIN freespin_games fsg ON fsg.freespin_id = fs.id
      WHERE fs.tenant_id = ${tenantId}::uuid
        AND fs.status = 'FINISHED'::"FreespinStatus"
        AND fs.finished_at >= ${dateFrom}
        AND fs.finished_at <= ${dateTo}
        AND fs.finished_amount IS NOT NULL
        AND fs.payout_wallet_type = 'REAL'::"FreespinPayoutWalletType"
        ${currencyFilter}
      GROUP BY fsg.game_id, fs.currency
    `;
  }

  private recordOrderBy(
    sortBy: string | undefined,
    sortOrder: 'asc' | 'desc',
    amountColumn: string,
  ) {
    const columns: Record<string, string> = {
      amount: amountColumn,
      date: 't.created_at',
      gameName: 'g.title',
      provider: 'COALESCE(gp.name, g.producer_name)',
      playerId: 's.player_id',
    };

    return this.dashboardOrderBy(
      columns[sortBy ?? ''] ?? amountColumn,
      sortOrder,
    );
  }

  private playerRoundsOrderBy(
    sortBy: string | undefined,
    sortOrder: 'asc' | 'desc',
  ) {
    const columns: Record<string, string> = {
      rounds: '"rounds"',
      lastPlayedAt: '"lastPlayedAt"',
      gameName: '"gameName"',
      provider: '"provider"',
      playerId: '"playerId"',
    };

    return this.dashboardOrderBy(
      columns[sortBy ?? ''] ?? '"rounds"',
      sortOrder,
    );
  }

  private activePlayerOrderBy(
    sortBy: string | undefined,
    sortOrder: 'asc' | 'desc',
  ) {
    const columns: Record<string, string> = {
      rounds: '"rounds"',
      totalBet: '"totalBet"',
      totalWin: '"totalWin"',
      ggr: '"ggr"',
      lastPlayedAt: '"lastPlayedAt"',
      playerId: '"playerId"',
    };

    return this.dashboardOrderBy(
      columns[sortBy ?? ''] ?? '"lastPlayedAt"',
      sortOrder,
    );
  }

  private dashboardOrderBy(column: string, sortOrder: 'asc' | 'desc') {
    return Prisma.sql`ORDER BY ${Prisma.raw(column)} ${Prisma.raw(sortOrder.toUpperCase())}`;
  }

  private dashboardPaginated<T>(
    items: T[],
    totalRows: Array<{ total: bigint | number }>,
    options: GamesDashboardMetricItemsOptions,
  ) {
    const total = Number(totalRows[0]?.total ?? 0);
    const totalPages = Math.ceil(total / options.limit);

    return {
      items,
      pagination: {
        page: options.page,
        limit: options.limit,
        total,
        totalPages,
        hasNextPage: options.page < totalPages,
        hasPreviousPage: options.page > 1,
      },
      filters: {
        currency: options.currency,
        search: options.search,
        minAmount: options.minAmount,
        maxAmount: options.maxAmount,
        sortBy: options.sortBy,
        sortOrder: options.sortOrder,
      },
    };
  }

  private async getTenantGameRestrictions(tenantId: string) {
    return this.prisma.gameExclusion.findMany({
      select: { gameId: true },
      where: { tenantId },
    });
  }

  private async getTenantProducerRestrictions(tenantId: string) {
    return this.prisma.producerExclusion.findMany({
      select: { producerId: true },
      where: { tenantId },
    });
  }

  private async getResponsibleGamingRestrictionForCatalog(
    playerId?: string,
  ): Promise<ResponsibleGamingRestrictionType | null> {
    if (!playerId) {
      return null;
    }

    try {
      const playerData =
        await this.playerResolver.getResponsibleGamingEffectiveStatus(playerId);
      return (
        getResponsibleGamingRestriction(playerData)?.restrictionType ?? null
      );
    } catch (error) {
      this.logger.warn(
        `Unable to resolve responsible gaming status for catalog player=${playerId}: ${error.message}`,
      );
      return null;
    }
  }

  private getGameBlockMetadata(
    game: RestrictableGame | null | undefined,
    restrictions: GameRestrictionSet,
    responsibleGamingRestriction: ResponsibleGamingRestrictionType | null,
  ): GameBlockMetadata {
    if (responsibleGamingRestriction) {
      return {
        isBlocked: true,
        blockReason: GameBlockReason.RESPONSIBLE_GAMING_RESTRICTED,
        restrictionType:
          responsibleGamingRestriction as unknown as GameRestrictionType,
      };
    }

    if (restrictions.allGamesBlocked) {
      return {
        isBlocked: true,
        blockReason: GameBlockReason.ALL_GAMES_BLOCKED,
      };
    }

    if (game && restrictions.restrictedGameIds.includes(game.id)) {
      return {
        isBlocked: true,
        blockReason: GameBlockReason.GAME_RESTRICTED,
      };
    }

    if (
      game?.producerId &&
      restrictions.restrictedProducerIds.includes(game.producerId)
    ) {
      return {
        isBlocked: true,
        blockReason: GameBlockReason.PRODUCER_RESTRICTED,
      };
    }

    return { isBlocked: false };
  }

  private withGameBlockMetadata<T extends RestrictableGame>(
    game: T,
    restrictions: GameRestrictionSet,
    responsibleGamingRestriction: ResponsibleGamingRestrictionType | null,
  ): T & GameBlockMetadata {
    return {
      ...game,
      ...this.getGameBlockMetadata(
        game,
        restrictions,
        responsibleGamingRestriction,
      ),
    };
  }

  private withoutProducerId<T extends { producerId?: string | null }>(
    game: T,
  ): Omit<T, 'producerId'> {
    const { producerId: _producerId, ...gameWithoutProducerId } = game;
    return gameWithoutProducerId;
  }

  private mapAmountRecord(
    transaction: {
      id: string;
      betAmount?: Prisma.Decimal;
      winAmount?: Prisma.Decimal;
      createdAt: Date;
      session: {
        playerId: string;
        game: {
          id: string;
          title: string;
          producerName: string;
          producer: {
            name: string;
          } | null;
        };
      };
    } | null,
    amountField: 'betAmount' | 'winAmount',
  ) {
    if (!transaction) return null;

    return {
      transactionId: transaction.id,
      playerId: this.maskPlayerId(transaction.session.playerId),
      gameId: transaction.session.game.id,
      gameName: transaction.session.game.title,
      provider:
        transaction.session.game.producer?.name ??
        transaction.session.game.producerName,
      amount: Number(transaction[amountField] || 0),
      date: transaction.createdAt.toISOString(),
    };
  }

  private mapRawAmountRecord(record: {
    transactionId: string;
    playerId: string;
    gameId: string;
    gameName: string;
    provider: string | null;
    amount: number;
    currency: string;
    date: Date;
  }) {
    return {
      transactionId: record.transactionId,
      playerId: this.maskPlayerId(record.playerId),
      gameId: record.gameId,
      gameName: record.gameName,
      provider: record.provider,
      amount: Number(record.amount || 0),
      currency: record.currency,
      date: record.date.toISOString(),
    };
  }

  private maskPlayerId(playerId: string) {
    return `PL-${playerId.slice(-4).toUpperCase()}`;
  }

  /**
   * Verifica si un productor está excluido para un tenant específico
   * @param producerId ID del productor
   * @param tenantId ID del tenant
   * @returns true si el productor está excluido, false en caso contrario
   */
  async isProducerExcludedForTenant(
    producerId: string,
    tenantId: string,
  ): Promise<boolean> {
    const exclusion = await this.prisma.producerExclusion.findUnique({
      where: {
        producerId_tenantId: { producerId, tenantId },
      },
    });
    return !!exclusion;
  }

  /**
   * Verifica si un juego está excluido para un tenant (por productor o juego directamente)
   * @param gameId ID del juego (interno)
   * @param tenantId ID del tenant
   * @returns Objeto con isExcluded y reason
   */
  async isGameExcludedForTenant(
    gameId: string,
    tenantId: string,
  ): Promise<{ isExcluded: boolean; reason?: string }> {
    // Verificar si el juego está directamente excluido
    const gameExclusion = await this.prisma.gameExclusion.findUnique({
      where: {
        gameId_tenantId: { gameId, tenantId },
      },
    });

    if (gameExclusion) {
      return {
        isExcluded: true,
        reason: gameExclusion.reason || 'Game is excluded for this tenant',
      };
    }

    // Verificar si el productor del juego está excluido
    const game = await this.prisma.game.findUnique({
      where: { id: gameId },
      select: { producerId: true },
    });

    if (game?.producerId) {
      const producerExcluded = await this.isProducerExcludedForTenant(
        game.producerId,
        tenantId,
      );
      if (producerExcluded) {
        return {
          isExcluded: true,
          reason: 'Game producer is excluded for this tenant',
        };
      }
    }

    return { isExcluded: false };
  }

  /**
   * Verifica si un juego (por externalId) está excluido para un tenant
   * @param externalId ID externo del juego
   * @param tenantId ID del tenant
   * @returns Objeto con isExcluded y reason
   */
  async isGameExcludedByExternalId(
    externalId: string,
    tenantId: string,
  ): Promise<{ isExcluded: boolean; reason?: string }> {
    const game = await this.prisma.game.findFirst({
      where: { externalId },
      select: { id: true, producerId: true },
    });

    if (!game) {
      return { isExcluded: false };
    }

    return this.isGameExcludedForTenant(game.id, tenantId);
  }

  /**
   * Verifica si un productor (por nombre) está excluido para un tenant
   * @param producerName Nombre del productor
   * @param tenantId ID del tenant
   * @returns Objeto con isExcluded y reason
   */
  async isProducerExcludedByName(
    producerName: string,
    tenantId: string,
  ): Promise<{ isExcluded: boolean; reason?: string }> {
    const producer = await this.prisma.gameProducer.findFirst({
      where: {
        name: { equals: producerName, mode: 'insensitive' },
      },
      select: { id: true },
    });

    if (!producer) {
      return { isExcluded: false };
    }

    const excluded = await this.isProducerExcludedForTenant(
      producer.id,
      tenantId,
    );
    if (excluded) {
      return {
        isExcluded: true,
        reason: 'Game producer is excluded for this tenant',
      };
    }

    return { isExcluded: false };
  }

  private async getMergedRestrictions(
    tenantId: string,
    deviceType?: RestrictionDeviceType,
    playerId?: string,
  ): Promise<GameRestrictionSet> {
    const [gameRestrictions, producerRestrictions] = await Promise.all([
      this.getTenantGameRestrictions(tenantId),
      this.getTenantProducerRestrictions(tenantId),
    ]);

    const restrictedGameIds = [
      ...gameRestrictions.map((restriction) => restriction.gameId),
    ];
    const restrictedProducerIds = [
      ...producerRestrictions.map((restriction) => restriction.producerId),
    ];

    let allGamesBlocked = false;

    try {
      const [
        effectiveRestrictions,
        playerGameRestrictions,
        playerProducerRestrictions,
        localPlayerGameRestrictions,
        localPlayerProducerRestrictions,
      ] = await Promise.all([
        this.getEffectiveRestrictionsFromCore(tenantId, deviceType, playerId),
        playerId
          ? this.playerResolver.getRestrictedGames(playerId, tenantId)
          : Promise.resolve({ data: [] }),
        playerId
          ? this.playerResolver.getRestrictedProducers(playerId, tenantId)
          : Promise.resolve({ data: [] }),
        playerId
          ? this.prisma.playerGameRestriction.findMany({
              where: {
                playerId,
                tenantId,
                isActive: true,
              },
              select: {
                gameId: true,
              },
            })
          : Promise.resolve([]),
        playerId
          ? this.prisma.playerProducerRestriction.findMany({
              where: {
                playerId,
                tenantId,
                isActive: true,
              },
              select: {
                producerId: true,
              },
            })
          : Promise.resolve([]),
      ]);

      allGamesBlocked = effectiveRestrictions.allGamesBlocked;

      restrictedGameIds.push(
        ...effectiveRestrictions.restrictedGameIds,
        ...playerGameRestrictions.data
          .filter((r) => r.isActive)
          .map((r) => r.gameId),
        ...localPlayerGameRestrictions.map((r) => r.gameId),
      );

      restrictedProducerIds.push(
        ...effectiveRestrictions.restrictedProducerIds,
      );

      const playerProducerIds = playerProducerRestrictions.data
        .filter((r) => r.isActive)
        .map((r) => r.producerId);
      restrictedProducerIds.push(
        ...playerProducerIds,
        ...localPlayerProducerRestrictions.map((r) => r.producerId),
      );
    } catch (error) {
      this.logger.error(`Error fetching merged restrictions: ${error.message}`);
      // Continue with local restrictions only (producer exclusions are already included)
    }

    return {
      allGamesBlocked,
      restrictedGameIds: [...new Set(restrictedGameIds)],
      restrictedProducerIds: [...new Set(restrictedProducerIds)],
    };
  }

  async findAll(
    params: PaginatedGamesDto,
    excludeFeaturedFromList: boolean,
    deviceType: RestrictionDeviceType,
    tenantId?: string,
    playerId?: string,
  ): Promise<PaginateResult<GameListDto>> {
    const where: Prisma.GameWhereInput = { active: true };

    if (params.search)
      where.OR = [
        { title: { contains: params.search, mode: 'insensitive' } },
        { theme: { contains: params.search, mode: 'insensitive' } },
      ];

    if (params.producer) where.producerId = params.producer;
    if (params.category) where.category = params.category;
    if (typeof params.live === 'boolean') where.live = params.live;
    if (typeof params.hasFreespins === 'boolean') {
      where.hasFreespins = params.hasFreespins;
    }

    let restrictions: GameRestrictionSet = {
      allGamesBlocked: false,
      restrictedGameIds: [],
      restrictedProducerIds: [],
    };

    if (tenantId) {
      restrictions = await this.getMergedRestrictions(
        tenantId,
        deviceType,
        playerId,
      );

      if (excludeFeaturedFromList) {
        const featuredGames = await this.prisma.featuredGame.findMany({
          where: { tenantId },
          select: { gameId: true },
        });
        if (featuredGames.length > 0) {
          const featuredGameIds = featuredGames.map((fg) => fg.gameId);
          where.AND = [
            ...(Array.isArray(where.AND)
              ? where.AND
              : where.AND
                ? [where.AND]
                : []),
            { id: { notIn: featuredGameIds } },
          ];
        }
      }
    }

    const responsibleGamingRestriction =
      await this.getResponsibleGamingRestrictionForCatalog(playerId);

    const result = await paginate<any, Prisma.GameFindManyArgs>(
      this.prisma.game,
      {
        args: {
          omit: {
            aggregatorId: true,
            devices: true,
            releasedAt: true,
            payout: true,
            volatilityRating: true,
            hitRate: true,
            hasJackpot: true,
            lines: true,
            ways: true,
            recalledAt: true,
          },
          include: { producer: true },
          where,
        },
        pagination: {
          limit: params.limit,
          cursor: params.cursor,
        },
      },
    );

    return {
      ...result,
      data: result.data.map((game) =>
        this.withoutProducerId(
          this.withGameBlockMetadata(
            game,
            restrictions,
            responsibleGamingRestriction,
          ),
        ),
      ) as GameListDto[],
    };
  }

  private async getEffectiveRestrictionsFromCore(
    tenantId: string,
    restrictedDevice?: RestrictionDeviceType,
    playerId?: string,
  ): Promise<{
    allGamesBlocked: boolean;
    restrictedGameIds: string[];
    restrictedProducerIds: string[];
  }> {
    try {
      const url = `${this.env.core.SERVICE_URL}/game-restrictions/effective`;
      const response = await firstValueFrom(
        this.httpService.get<any>(url, {
          params: {
            tenantId,
            ...(restrictedDevice && { deviceType: restrictedDevice }),
            ...(playerId && { playerId }),
          },
        }),
      );

      return {
        allGamesBlocked: response.data?.allGamesBlocked === true,
        restrictedGameIds: Array.isArray(response.data?.restrictedGameIds)
          ? response.data.restrictedGameIds
          : [],
        restrictedProducerIds: Array.isArray(
          response.data?.restrictedProducerIds,
        )
          ? response.data.restrictedProducerIds
          : [],
      };
    } catch (error) {
      console.error(
        `Error calling core effective game-restrictions: ${error.message}`,
      );
      return {
        allGamesBlocked: false,
        restrictedGameIds: [],
        restrictedProducerIds: [],
      };
    }
  }

  async findById(id: string) {
    const game = await this.prisma.game.findUnique({
      where: { id },
    });

    if (!game) throw new NotFoundException('Game not found');
  }

  async findByIdBBlocked(
    id: string,
    tenantId?: string,
    deviceType?: RestrictionDeviceType,
    playerId?: string,
  ): Promise<GameListDto> {
    const game = await this.prisma.game.findUnique({
      where: { id, active: true },
      omit: {
        aggregatorId: true,
        devices: true,
        releasedAt: true,
        payout: true,
        volatilityRating: true,
        hitRate: true,
        hasJackpot: true,
        lines: true,
        ways: true,
        recalledAt: true,
      },
      include: { producer: true },
    });

    if (!game) throw new NotFoundException('Game not found');

    const restrictions = tenantId
      ? await this.getMergedRestrictions(tenantId, deviceType, playerId)
      : {
          allGamesBlocked: false,
          restrictedGameIds: [],
          restrictedProducerIds: [],
        };
    const responsibleGamingRestriction =
      await this.getResponsibleGamingRestrictionForCatalog(playerId);

    return this.withoutProducerId(
      this.withGameBlockMetadata(
        game,
        restrictions,
        responsibleGamingRestriction,
      ),
    ) as GameListDto;
  }

  findByExternalId(externalId: string) {
    return this.prisma.game.findFirst({
      where: { externalId },
    });
  }

  async getCategories(params: GetCategoriesListDto) {
    const where: Prisma.GameWhereInput = {};

    if (typeof params.live === 'boolean') where.live = params.live;

    const categories = await this.prisma.game.groupBy({
      by: ['category'],
      where,
      _count: { category: true },
      orderBy: { _count: { category: 'desc' } },
    });

    return categories
      .map((c) => ({
        category: c.category,
        count: c._count.category,
      }))
      .filter((c) => {
        if (!params.search) return true;

        return c.category.toLowerCase().includes(params.search?.toLowerCase());
      });
  }

  async getRolloverMetadata(body: RolloverMetadataRequestDto) {
    const gameIds = [
      ...new Set(
        (body.gameIds ?? []).map((gameId) => gameId.trim()).filter(Boolean),
      ),
    ];
    const categories = [
      ...new Set(
        (body.categories ?? [])
          .map((category) => category.trim().toLowerCase())
          .filter(Boolean),
      ),
    ];

    const games = gameIds.length
      ? await this.prisma.game.findMany({
          where: {
            id: { in: gameIds },
            active: true,
          },
          select: {
            id: true,
            externalId: true,
            codeName: true,
            producerName: true,
            title: true,
            category: true,
            theme: true,
            live: true,
            active: true,
            thumbnails: true,
            producer: {
              select: {
                id: true,
                name: true,
                thumbnails: true,
              },
            },
          },
        })
      : [];

    const validCategories = new Set<string>(Object.values(GameCategory));
    const foundGameIds = new Set(games.map((game) => game.id));
    const foundCategories = categories.filter((category) =>
      validCategories.has(category),
    );

    return {
      games,
      categories: foundCategories.map((category) => ({
        category,
        exists: true,
      })),
      missingGameIds: gameIds.filter((gameId) => !foundGameIds.has(gameId)),
      missingCategories: categories.filter(
        (category) => !validCategories.has(category),
      ),
    };
  }

  async createSessionForPlayer(data: CreateSessionForUserParams) {
    await this.findById(data.gameId);

    const ipCountry =
      this.geolocation.getCountryFromIp(data.playerIp) ?? 'UNKNOWN';

    return this.prisma.playerGameSession.create({
      data: {
        game: {
          connect: { id: data.gameId },
        },
        playerIp: data.playerIp,
        clientType: data.clientType,
        restrictionDeviceType: data.restrictionDeviceType,
        playerId: data.playerId,
        tenantId: data.tenantId,
        playerCountry: ipCountry,
      },
      include: {
        game: true,
      },
    });
  }

  async getPlayerTransactions(
    playerId: string,
    tenantId: string,
    filters: GetPlayerTransactionsDto,
  ) {
    const { page = 1, limit = 10 } = filters;
    const where = this.buildPlayerTransactionsWhere(
      playerId,
      tenantId,
      filters,
    );
    const freespinWhere = this.buildPlayerFreespinTransactionsWhere(
      playerId,
      tenantId,
      filters,
    );

    const skip = (page - 1) * limit;
    const take = skip + limit;

    const [transactions, transactionTotal, freespins, freespinTotal] =
      await Promise.all([
        this.prisma.gameSessionTransaction.findMany({
          where,
          include: this.getPlayerTransactionsInclude(),
          orderBy: {
            createdAt: 'desc',
          },
          take,
        }),
        this.prisma.gameSessionTransaction.count({ where }),
        freespinWhere
          ? this.prisma.freespin.findMany({
              where: freespinWhere,
              include: this.getPlayerFreespinTransactionsInclude(),
              orderBy: { finishedAt: 'desc' },
              take,
            })
          : Promise.resolve([]),
        freespinWhere
          ? this.prisma.freespin.count({ where: freespinWhere })
          : Promise.resolve(0),
      ]);

    const walletTypesById = await this.getWalletTypesByIds(
      transactions.map((transaction) => transaction.walletId),
    );
    const freespinWalletTransactions =
      await this.getFreespinWalletTransactionsByReferenceId(
        freespins,
        tenantId,
      );
    const mappedTransactions = this.mapPlayerTransactions(
      transactions,
      walletTypesById,
    );
    const mappedFreespins = this.mapPlayerFreespinTransactions(
      freespins,
      freespinWalletTransactions,
    );

    return {
      data: this.paginateMergedPlayerTransactions(
        [...mappedTransactions, ...mappedFreespins],
        skip,
        limit,
      ),
      total: transactionTotal + freespinTotal,
      page,
      limit,
    };
  }

  async getPlayersTransactionsSummary(
    tenantId: string,
    filters: GetPlayersTransactionsSummaryDto,
  ) {
    const playerIds = [...new Set(filters.playerIds.filter(Boolean))];

    if (playerIds.length === 0) {
      return { data: [], totalBetAmount: 0, totalWinAmount: 0 };
    }

    const currencyFilter = filters.currency
      ? Prisma.sql`AND t.currency = ${filters.currency}`
      : Prisma.empty;

    const rows = await this.prisma.$queryRaw<
      Array<{
        playerId: string;
        betAmount: Prisma.Decimal | string | number | null;
        winAmount: Prisma.Decimal | string | number | null;
      }>
    >(Prisma.sql`
      SELECT
        s.player_id AS "playerId",
        COALESCE(SUM(t.bet_amount), 0) AS "betAmount",
        COALESCE(SUM(t.win_amount), 0) AS "winAmount"
      FROM game_session_transactions t
      INNER JOIN player_game_sessions s ON s.id = t.session_id
      WHERE s.tenant_id = ${tenantId}
        AND s.player_id IN (${Prisma.join(playerIds)})
        AND t.created_at >= ${filters.dateFrom}
        AND t.created_at <= ${filters.dateTo}
        AND t.status = 'OK'::"TransactionStatus"
        ${currencyFilter}
      GROUP BY s.player_id
    `);

    const data = rows.map((row) => ({
      playerId: row.playerId,
      betAmount: Number(row.betAmount ?? 0),
      winAmount: Number(row.winAmount ?? 0),
    }));

    return {
      data,
      totalBetAmount: data.reduce((sum, row) => sum + row.betAmount, 0),
      totalWinAmount: data.reduce((sum, row) => sum + row.winAmount, 0),
    };
  }

  async getPlayerPromoTransactions(
    playerId: string,
    tenantId: string,
    filters: GetPlayerPromoTransactionsDto,
  ) {
    const { page = 1, limit = 10 } = filters;
    const where = this.buildPlayerPromoTransactionsWhere(
      playerId,
      tenantId,
      filters,
    );

    const skip = (page - 1) * limit;

    const [transactions, total] = await this.prisma.$transaction([
      this.prisma.promoTransaction.findMany({
        where,
        include: this.getPlayerPromoTransactionsInclude(),
        orderBy: {
          processedAt: 'desc',
        },
        skip,
        take: limit,
      }),
      this.prisma.promoTransaction.count({ where }),
    ]);

    return {
      data: this.mapPlayerPromoTransactions(transactions),
      total,
      page,
      limit,
    };
  }

  async getPlayerBonusMetrics(
    playerId: string,
    tenantId: string,
    currency: string,
    startDate: Date,
    endDate: Date,
  ) {
    const [sessionCount, aggregate] = await this.prisma.$transaction([
      this.prisma.playerGameSession.count({
        where: { playerId, tenantId },
      }),
      this.prisma.gameSessionTransaction.aggregate({
        where: {
          session: {
            playerId,
            tenantId,
          },
          createdAt: {
            gte: startDate,
            lte: endDate,
          },
          currency,
          status: TransactionStatus.OK,
        },
        _sum: {
          betAmount: true,
          winAmount: true,
        },
      }),
    ]);

    if (sessionCount === 0) {
      throw new NotFoundException('Player not found for tenant');
    }

    const totalWagered = aggregate._sum.betAmount
      ? Number(aggregate._sum.betAmount)
      : 0;
    const totalWin = aggregate._sum.winAmount
      ? Number(aggregate._sum.winAmount)
      : 0;
    const ggr = totalWagered - totalWin;

    return {
      totalWagered,
      ggr,
    };
  }

  async getPlayerGameSessions(
    playerId: string,
    tenantId: string,
    filters: GetPlayerGameSessionsDto,
  ) {
    const { page = 1, limit = 10 } = filters;
    const where = this.buildPlayerGameSessionsWhere(
      playerId,
      tenantId,
      filters,
    );

    const skip = (page - 1) * limit;

    const [sessions, total] = await this.prisma.$transaction([
      this.prisma.playerGameSession.findMany({
        where,
        include: this.getPlayerGameSessionsInclude(),
        orderBy: {
          createdAt: 'desc',
        },
        skip,
        take: limit,
      }),
      this.prisma.playerGameSession.count({ where }),
    ]);

    const mappedSessions = this.mapPlayerGameSessions(sessions);
    const walletTypeBySession = await this.getWalletTypeBySession(
      mappedSessions.map((session) => session.id),
    );

    return {
      data: this.attachWalletTypeToSessions(
        mappedSessions,
        walletTypeBySession,
      ),
      total,
      page,
      limit,
    };
  }

  async getPlayerGameSessionsExport(
    playerId: string,
    tenantId: string,
    filters: GetPlayerGameSessionsDto,
  ) {
    const where = this.buildPlayerGameSessionsWhere(
      playerId,
      tenantId,
      filters,
    );

    const sessions = await this.prisma.playerGameSession.findMany({
      where,
      include: this.getPlayerGameSessionsInclude(),
      orderBy: {
        createdAt: 'desc',
      },
    });

    const mappedSessions = this.mapPlayerGameSessions(sessions);
    const walletTypeBySession = await this.getWalletTypeBySession(
      mappedSessions.map((session) => session.id),
    );

    return this.attachWalletTypeToSessions(mappedSessions, walletTypeBySession);
  }

  async getLastPlayedGames(
    playerId: string,
    tenantId: string,
    filters: GetLastPlayedGamesDto,
    deviceType: RestrictionDeviceType,
  ) {
    const { limit = 20 } = filters;

    const restrictions = await this.getMergedRestrictions(
      tenantId,
      deviceType,
      playerId,
    );
    const responsibleGamingRestriction =
      await this.getResponsibleGamingRestrictionForCatalog(playerId);

    // Obtener las últimas sesiones del jugador con información del juego
    const sessions = await this.prisma.playerGameSession.findMany({
      where: {
        playerId,
        tenantId,
      },
      include: {
        game: {
          select: {
            id: true,
            title: true,
            codeName: true,
            externalId: true,
            category: true,
            producerId: true,
            producer: {
              select: {
                name: true,
              },
            },
            thumbnails: true,
            live: true,
            active: true,
            devices: true,
          },
        },
      },
      orderBy: {
        createdAt: 'desc',
      },
      take: 100, // Tomamos más para poder filtrar y quedarnos con los únicos
    });

    // Filtrar juegos restringidos y mapear a estructura única por juego
    const seenGames = new Set<string>();
    const uniqueGames = [];

    for (const session of sessions) {
      if (!session.game || !session.game.active) continue;

      // Solo agregar juegos únicos (el primero de cada juego es el más reciente)
      if (!seenGames.has(session.game.id)) {
        seenGames.add(session.game.id);
        uniqueGames.push(
          this.withGameBlockMetadata(
            {
              id: session.game.id,
              title: session.game.title,
              codeName: session.game.codeName,
              externalId: session.game.externalId,
              category: session.game.category,
              producer: session.game.producer?.name,
              producerId: session.game.producerId,
              thumbnails: session.game.thumbnails,
              live: session.game.live,
              devices: session.game.devices,
              lastPlayedAt: session.createdAt,
            },
            restrictions,
            responsibleGamingRestriction,
          ),
        );

        // Si alcanzamos el límite, detenemos
        if (uniqueGames.length >= limit) {
          break;
        }
      }
    }

    return uniqueGames;
  }

  async getPlayerTransactionsExport(
    playerId: string,
    tenantId: string,
    filters: GetPlayerTransactionsDto,
  ) {
    const where = this.buildPlayerTransactionsWhere(
      playerId,
      tenantId,
      filters,
    );
    const freespinWhere = this.buildPlayerFreespinTransactionsWhere(
      playerId,
      tenantId,
      filters,
    );

    const [transactions, freespins] = await Promise.all([
      this.prisma.gameSessionTransaction.findMany({
        where,
        include: this.getPlayerTransactionsInclude(),
        orderBy: {
          createdAt: 'desc',
        },
      }),
      freespinWhere
        ? this.prisma.freespin.findMany({
            where: freespinWhere,
            include: this.getPlayerFreespinTransactionsInclude(),
            orderBy: { finishedAt: 'desc' },
          })
        : Promise.resolve([]),
    ]);

    const walletTypesById = await this.getWalletTypesByIds(
      transactions.map((transaction) => transaction.walletId),
    );
    const freespinWalletTransactions =
      await this.getFreespinWalletTransactionsByReferenceId(
        freespins,
        tenantId,
      );

    return this.sortPlayerTransactionsByDate([
      ...this.mapPlayerTransactions(transactions, walletTypesById),
      ...this.mapPlayerFreespinTransactions(
        freespins,
        freespinWalletTransactions,
      ),
    ]);
  }

  async getPlayerPromoTransactionsExport(
    playerId: string,
    tenantId: string,
    filters: GetPlayerPromoTransactionsDto,
  ) {
    const where = this.buildPlayerPromoTransactionsWhere(
      playerId,
      tenantId,
      filters,
    );

    const transactions = await this.prisma.promoTransaction.findMany({
      where,
      include: this.getPlayerPromoTransactionsInclude(),
      orderBy: {
        processedAt: 'desc',
      },
    });

    return this.mapPlayerPromoTransactions(transactions);
  }

  private buildPlayerTransactionsWhere(
    playerId: string,
    tenantId: string,
    filters: GetPlayerTransactionsDto,
  ): Prisma.GameSessionTransactionWhereInput {
    const { currency, dateFrom, dateTo, types, gameId } = filters;

    const sessionWhere: Prisma.PlayerGameSessionWhereInput = {
      playerId,
      tenantId,
    };

    if (gameId) {
      sessionWhere.gameId = gameId;
    }

    const where: Prisma.GameSessionTransactionWhereInput = {
      session: sessionWhere,
    };

    if (currency) {
      where.currency = currency;
    }

    if (types && types.length > 0) {
      where.type = { in: types };
    }

    if (dateFrom || dateTo) {
      where.createdAt = {
        ...(dateFrom ? { gte: dateFrom } : {}),
        ...(dateTo ? { lte: dateTo } : {}),
      };
    }

    return where;
  }

  private buildPlayerFreespinTransactionsWhere(
    playerId: string,
    tenantId: string,
    filters: GetPlayerTransactionsDto,
  ): Prisma.FreespinWhereInput | null {
    const { currency, dateFrom, dateTo, types, gameId } = filters;

    if (types?.length && !types.includes(SessionTransactionType.WIN)) {
      return null;
    }

    const where: Prisma.FreespinWhereInput = {
      playerId,
      tenantId,
      status: FreespinStatus.FINISHED,
      finishedAmount: { not: null },
      finishedAt: {
        not: null,
        ...(dateFrom ? { gte: dateFrom } : {}),
        ...(dateTo ? { lte: dateTo } : {}),
      },
    };

    if (currency) {
      where.currency = currency;
    }

    if (gameId) {
      where.games = { some: { gameId } };
    }

    return where;
  }

  private buildPlayerGameSessionsWhere(
    playerId: string,
    tenantId: string,
    filters: GetPlayerGameSessionsDto,
  ): Prisma.PlayerGameSessionWhereInput {
    const { gameId, clientType, dateFrom, dateTo } = filters;

    const where: Prisma.PlayerGameSessionWhereInput = {
      playerId,
      tenantId,
    };

    if (gameId) {
      where.gameId = gameId;
    }

    if (clientType) {
      where.clientType = clientType;
    }

    if (dateFrom || dateTo) {
      where.createdAt = {
        ...(dateFrom ? { gte: dateFrom } : {}),
        ...(dateTo ? { lte: dateTo } : {}),
      };
    }

    return where;
  }

  private getPlayerTransactionsInclude() {
    return {
      session: {
        select: {
          id: true,
          gameId: true,
          playerId: true,
          game: {
            select: {
              id: true,
              title: true,
              category: true,
              producer: {
                select: {
                  name: true,
                },
              },
            },
          },
        },
      },
    };
  }

  private getPlayerFreespinTransactionsInclude() {
    return {
      games: {
        take: 1,
        select: {
          game: {
            select: {
              id: true,
              title: true,
              category: true,
              producer: {
                select: {
                  name: true,
                },
              },
            },
          },
        },
      },
    };
  }

  private getPlayerGameSessionsInclude() {
    return {
      game: {
        select: {
          id: true,
          title: true,
          category: true,
          producer: {
            select: {
              name: true,
            },
          },
        },
      },
    };
  }

  private mapPlayerTransactions(
    transactions: any[],
    walletTypesById?: Map<string, string>,
  ) {
    return transactions.map((transaction) => ({
      id: transaction.id,
      roundId: transaction.roundId,
      externalId: transaction.externalId,
      type: transaction.type,
      source: 'GAME',
      status: transaction.status,
      walletId: transaction.walletId,
      walletType: walletTypesById?.get(transaction.walletId) ?? null,
      currency: transaction.currency,
      betAmount: transaction.betAmount,
      winAmount: transaction.winAmount,
      balanceBefore: transaction.balanceBefore,
      balanceAfter: transaction.balanceAfter,
      betAmountCash: transaction.betAmountCash,
      betAmountPromo: transaction.betAmountPromo,
      winAmountCash: transaction.winAmountCash,
      winAmountPromo: transaction.winAmountPromo,
      isJackpot: transaction.isJackpot,
      jackpotAmount: transaction.jackpotAmount,
      sessionId: transaction.sessionId,
      playerId: transaction.session?.playerId,
      game: transaction.session?.game
        ? {
            id: transaction.session.game.id,
            title: transaction.session.game.title,
            category: transaction.session.game.category,
            producerName: transaction.session.game.producer?.name,
          }
        : null,
      createdAt: transaction.createdAt,
      updatedAt: transaction.updatedAt,
    }));
  }

  private mapPlayerFreespinTransactions(
    freespins: any[],
    walletTransactionsByReferenceId = new Map<string, any>(),
  ) {
    return freespins.map((freespin) => {
      const game = freespin.games?.[0]?.game;
      const id = `freespin:${freespin.id}`;
      const amount = freespin.finishedAmount ?? '0';
      const walletTransaction = walletTransactionsByReferenceId.get(
        freespin.id,
      );

      return {
        id,
        roundId: id,
        externalId: id,
        type: SessionTransactionType.WIN,
        source: 'FREESPIN',
        status: TransactionStatus.OK,
        walletId: walletTransaction?.walletId ?? 'NOT-APPLICABLE',
        walletType:
          walletTransaction?.walletType ?? freespin.payoutWalletType ?? null,
        currency: freespin.currency ?? walletTransaction?.currency ?? '',
        betAmount: '0',
        winAmount: amount,
        balanceBefore: walletTransaction?.balanceBefore ?? null,
        balanceAfter: walletTransaction?.balanceAfter ?? null,
        betAmountCash: '0',
        betAmountPromo: '0',
        winAmountCash: '0',
        winAmountPromo: '0',
        isJackpot: false,
        jackpotAmount: '0',
        sessionId: null,
        playerId: freespin.playerId,
        game: game
          ? {
              id: game.id,
              title: game.title,
              category: game.category,
              producerName: game.producer?.name,
            }
          : null,
        createdAt: freespin.finishedAt,
        updatedAt: freespin.finishedAt,
      };
    });
  }

  private async getFreespinWalletTransactionsByReferenceId(
    freespins: any[],
    tenantId: string,
  ) {
    const referenceIds = freespins
      .map((freespin) => freespin.id)
      .filter(Boolean);

    if (referenceIds.length === 0) return new Map<string, any>();

    try {
      const transactions =
        await this.walletsService.getTransactionsByReferenceIds(
          referenceIds,
          tenantId,
        );

      return new Map(
        transactions
          .filter((transaction) => transaction.referenceId)
          .map((transaction) => [transaction.referenceId, transaction]),
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      this.logger.warn(
        `Failed to resolve freespin wallet transactions: ${message}`,
      );
      return new Map<string, any>();
    }
  }

  private paginateMergedPlayerTransactions(
    transactions: any[],
    skip: number,
    limit: number,
  ) {
    return this.sortPlayerTransactionsByDate(transactions).slice(
      skip,
      skip + limit,
    );
  }

  private sortPlayerTransactionsByDate(transactions: any[]) {
    return transactions.sort((a, b) => {
      const bTime = new Date(b.createdAt).getTime();
      const aTime = new Date(a.createdAt).getTime();
      return bTime - aTime;
    });
  }

  private mapPlayerGameSessions(sessions: any[]) {
    return sessions.map((session) => ({
      id: session.id,
      playerId: session.playerId,
      tenantId: session.tenantId,
      gameId: session.gameId,
      playerIp: session.playerIp,
      playerCountry: session.playerCountry,
      clientType: session.clientType,
      createdAt: session.createdAt,
      walletType: null,
      game: session.game
        ? {
            id: session.game.id,
            title: session.game.title,
            category: session.game.category,
            producerName: session.game.producer?.name,
          }
        : null,
    }));
  }

  private async getWalletIdsBySession(sessionIds: string[]) {
    if (sessionIds.length === 0) return new Map<string, string[]>();

    const rows = await this.prisma.gameSessionTransaction.findMany({
      where: { sessionId: { in: sessionIds } },
      select: { sessionId: true, walletId: true },
    });

    const walletIdsBySession = new Map<string, Set<string>>();
    for (const row of rows) {
      if (!row.walletId) continue;
      const existing = walletIdsBySession.get(row.sessionId);
      if (existing) {
        existing.add(row.walletId);
      } else {
        walletIdsBySession.set(row.sessionId, new Set([row.walletId]));
      }
    }

    const normalized = new Map<string, string[]>();
    for (const [sessionId, walletIds] of walletIdsBySession.entries()) {
      normalized.set(sessionId, Array.from(walletIds).sort());
    }

    return normalized;
  }

  private async getWalletTypeBySession(sessionIds: string[]) {
    const walletIdsBySession = await this.getWalletIdsBySession(sessionIds);
    const walletIds = Array.from(walletIdsBySession.values()).flat();
    const walletTypesById = await this.getWalletTypesByIds(walletIds);

    const walletTypeBySession = new Map<string, string>();
    for (const [
      sessionId,
      walletIdsForSession,
    ] of walletIdsBySession.entries()) {
      let selectedType: string | undefined;
      for (const walletId of walletIdsForSession) {
        const type = walletTypesById.get(walletId);
        if (type) {
          selectedType = type;
          break;
        }
      }
      if (selectedType) {
        walletTypeBySession.set(sessionId, selectedType);
      }
    }

    return walletTypeBySession;
  }

  private attachWalletTypeToSessions(
    sessions: Array<{ id: string } & Record<string, unknown>>,
    walletTypeBySession: Map<string, string>,
  ) {
    return sessions.map((session) => ({
      ...session,
      walletType: walletTypeBySession.get(session.id) ?? null,
    }));
  }

  private async getWalletTypesByIds(walletIds: string[]) {
    const normalizedIds = Array.from(
      new Set(walletIds.filter((walletId) => this.isValidWalletId(walletId))),
    );

    if (normalizedIds.length === 0) return new Map<string, string>();

    const results = await Promise.all(
      normalizedIds.map(async (walletId) => {
        try {
          const wallet = await this.walletsService.getWalletById(walletId);
          return [walletId, wallet.type] as const;
        } catch (error) {
          const message =
            error instanceof Error ? error.message : 'Unknown error';
          this.logger.warn(
            `Failed to resolve wallet type for wallet ${walletId}: ${message}`,
          );
          return [walletId, 'UNKNOWN'] as const;
        }
      }),
    );

    return new Map<string, string>(results);
  }

  private isValidWalletId(walletId?: string) {
    if (!walletId) return false;
    if (walletId === '-' || walletId === 'NOT-APPLICABLE') return false;
    return true;
  }

  private buildPlayerPromoTransactionsWhere(
    playerId: string,
    tenantId: string,
    filters: GetPlayerPromoTransactionsDto,
  ): Prisma.PromoTransactionWhereInput {
    const { currency, dateFrom, dateTo, types, gameId } = filters;

    const where: Prisma.PromoTransactionWhereInput = {
      tenantId,
      playerId,
    };

    if (gameId) {
      where.gameId = gameId;
    }

    if (currency) {
      where.currency = currency;
    }

    if (types && types.length > 0) {
      where.type = { in: types };
    }

    if (dateFrom || dateTo) {
      where.processedAt = {
        ...(dateFrom ? { gte: dateFrom } : {}),
        ...(dateTo ? { lte: dateTo } : {}),
      };
    }

    return where;
  }

  private getPlayerPromoTransactionsInclude() {
    return {
      provider: {
        select: {
          id: true,
          name: true,
          code: true,
        },
      },
      game: {
        select: {
          id: true,
          title: true,
          category: true,
          producer: {
            select: {
              name: true,
            },
          },
        },
      },
    };
  }

  private mapPlayerPromoTransactions(transactions: any[]) {
    return transactions.map((transaction) => ({
      id: transaction.id,
      externalId: transaction.externalId,
      rollbackId: transaction.rollbackId,
      type: transaction.type,
      status: transaction.status,
      currency: transaction.currency,
      amount: transaction.amount,
      gain:
        transaction.balanceAfter != null && transaction.balanceBefore != null
          ? new Prisma.Decimal(transaction.balanceAfter).minus(
              transaction.balanceBefore,
            )
          : null,
      prizeDetails: transaction.prizeDetails,
      eventId: transaction.eventId,
      eventType: transaction.eventType,
      balanceBefore: transaction.balanceBefore,
      balanceAfter: transaction.balanceAfter,
      processedAt: transaction.processedAt,
      updatedAt: transaction.updatedAt,
      details: transaction.details,
      provider: transaction.provider,
      game: transaction.game
        ? {
            id: transaction.game.id,
            title: transaction.game.title,
            category: transaction.game.category,
            producerName: transaction.game.producer?.name,
          }
        : null,
    }));
  }

  async searchInternal(term: string) {
    if (!term || term.length < 3) {
      return [];
    }

    return this.prisma.game.findMany({
      where: {
        title: { contains: term, mode: 'insensitive' },
        active: true,
      },
      select: {
        id: true,
        title: true,
      },
      take: 20,
    });
  }

  // --- MÉTODOS AÑADIDOS PARA RESTRICCIONES DE JUGADOR ---

  // Game Restrictions
  getPlayerGameRestrictions(playerId: string, tenantId: string) {
    return this.prisma.playerGameRestriction.findMany({
      where: { playerId, tenantId, isActive: true },
      include: {
        game: {
          select: {
            id: true,
            title: true,
            producer: {
              select: {
                name: true,
              },
            },
          },
        },
      },
      orderBy: {
        createdAt: 'desc',
      },
    });
  }

  addPlayerGameRestriction(dto: CreatePlayerGameRestrictionDto) {
    return this.prisma.playerGameRestriction.create({
      data: dto,
    });
  }

  removePlayerGameRestriction(restrictionId: string) {
    return this.prisma.playerGameRestriction.delete({
      where: { id: restrictionId },
    });
  }

  /**
   * Verifica si un jugador tiene acceso a un juego específico
   * @param playerId ID del jugador
   * @param gameId ID del juego
   * @param tenantId ID del tenant
   * @returns true si tiene acceso, false si está restringido
   */
  async checkAccessInGames(
    playerId: string,
    gameId: string,
    tenantId: string,
    deviceType?: RestrictionDeviceType,
  ): Promise<{ hasAccess: boolean; reason?: string }> {
    const game = await this.prisma.game.findUnique({
      where: { id: gameId },
      select: { id: true, producerId: true },
    });

    if (!game) {
      return {
        hasAccess: false,
        reason: 'Game not found',
      };
    }

    const restrictions = await this.getMergedRestrictions(
      tenantId,
      deviceType,
      playerId,
    );

    if (restrictions.allGamesBlocked) {
      return {
        hasAccess: false,
        reason: GamesRepository.ALL_GAMES_BLOCKED_REASON,
      };
    }

    if (restrictions.restrictedGameIds.includes(gameId)) {
      return {
        hasAccess: false,
        reason: GamesRepository.GAME_RESTRICTED_REASON,
      };
    }

    if (
      game.producerId &&
      restrictions.restrictedProducerIds.includes(game.producerId)
    ) {
      return {
        hasAccess: false,
        reason: GamesRepository.PRODUCER_RESTRICTED_REASON,
      };
    }

    return { hasAccess: true };
  }

  // Producer Restrictions
  getPlayerProducerRestrictions(playerId: string, tenantId: string) {
    return this.prisma.playerProducerRestriction.findMany({
      where: { playerId, tenantId, isActive: true },
      include: {
        producer: {
          select: { id: true, name: true },
        },
      },
      orderBy: {
        createdAt: 'desc',
      },
    });
  }

  addPlayerProducerRestriction(dto: CreatePlayerProducerRestrictionDto) {
    return this.prisma.playerProducerRestriction.create({
      data: dto,
    });
  }

  removePlayerProducerRestriction(restrictionId: string) {
    return this.prisma.playerProducerRestriction.delete({
      where: { id: restrictionId },
    });
  }

  // --- AÑADIDO: Método para buscar productores (CORREGIDO) ---
  getProducers() {
    return this.prisma.gameProducer.findMany({
      select: {
        id: true,
        name: true,
      },
      orderBy: {
        name: 'asc',
      },
    });
  }

  // --- Player Favorite Games ---
  async getPlayerFavoritegames(
    playerId: string,
    deviceType: RestrictionDeviceType,
    tenantId?: string,
  ) {
    const favoriteGames = await this.prisma.playerFavoriteGames.findMany({
      where: { playerId },
      include: {
        game: {
          select: {
            id: true,
            externalId: true,
            codeName: true,
            producerName: true,
            title: true,
            category: true,
            theme: true,
            live: true,
            active: true,
            thumbnails: true,
            producerId: true,
            producer: {
              select: {
                id: true,
                name: true,
                thumbnails: true,
              },
            },
          },
        },
      },
      orderBy: {
        createdAt: 'desc',
      },
    });

    // Si no hay tenantId, retornar todos
    if (!tenantId) {
      return favoriteGames.map((favoriteGame) => ({
        ...favoriteGame,
        game: favoriteGame.game
          ? this.withoutProducerId(favoriteGame.game)
          : favoriteGame.game,
      }));
    }

    const restrictions = await this.getMergedRestrictions(
      tenantId,
      deviceType,
      playerId,
    );
    const responsibleGamingRestriction =
      await this.getResponsibleGamingRestrictionForCatalog(playerId);

    return favoriteGames.map((favoriteGame) => ({
      ...favoriteGame,
      game: favoriteGame.game
        ? this.withoutProducerId(
            this.withGameBlockMetadata(
              favoriteGame.game,
              restrictions,
              responsibleGamingRestriction,
            ),
          )
        : favoriteGame.game,
    }));
  }

  async getPlayerFavoritegame(favoriteGameId: string, tenantId?: string) {
    const favoriteGame = await this.prisma.playerFavoriteGames.findUnique({
      where: { id: favoriteGameId },
      include: {
        game: {
          select: {
            id: true,
            externalId: true,
            codeName: true,
            producerName: true,
            title: true,
            category: true,
            theme: true,
            live: true,
            active: true,
            thumbnails: true,
            producerId: true,
            producer: {
              select: {
                id: true,
                name: true,
                thumbnails: true,
              },
            },
          },
        },
      },
    });

    if (!favoriteGame || !favoriteGame.game) return null;

    // Si no hay tenantId, retornar el juego
    if (!tenantId) {
      return {
        ...favoriteGame,
        game: this.withoutProducerId(favoriteGame.game),
      };
    }

    const restrictions = await this.getMergedRestrictions(
      tenantId,
      undefined,
      favoriteGame.playerId,
    );
    const responsibleGamingRestriction =
      await this.getResponsibleGamingRestrictionForCatalog(
        favoriteGame.playerId,
      );

    return {
      ...favoriteGame,
      game: this.withoutProducerId(
        this.withGameBlockMetadata(
          favoriteGame.game,
          restrictions,
          responsibleGamingRestriction,
        ),
      ),
    };
  }

  addPlayerFavoriteGame(dto: CreatePlayerFavoriteGameInput) {
    return this.prisma.playerFavoriteGames.upsert({
      where: {
        playerId_gameId: {
          playerId: dto.playerId,
          gameId: dto.gameId,
        },
      },
      update: {},
      create: dto,
    });
  }

  removePlayerFavoriteGame(favoriteGameId: string) {
    return this.prisma.playerFavoriteGames.delete({
      where: { id: favoriteGameId },
    });
  }

  async getFeaturedGames(
    tenantId: string,
    deviceType?: RestrictionDeviceType,
    playerId?: string,
  ) {
    const restrictions = await this.getMergedRestrictions(
      tenantId,
      deviceType,
      playerId,
    );
    const responsibleGamingRestriction =
      await this.getResponsibleGamingRestrictionForCatalog(playerId);

    // 2. Buscar en BD incluyendo los campos nuevos (thumbnails, devices, category)
    const featuredGames = await this.prisma.featuredGame.findMany({
      where: { tenantId },
      include: {
        game: {
          select: {
            id: true,
            title: true,
            producerId: true,
            // ▼▼▼ CAMPOS AGREGADOS PARA EL ENDPOINT PÚBLICO ▼▼▼
            thumbnails: true,
            category: true,
            devices: true,
            // ▲▲▲ ----------------------------------------- ▲▲▲
            producer: {
              select: {
                name: true,
              },
            },
          },
        },
      },
      orderBy: [{ position: 'asc' }, { createdAt: 'desc' }],
    });

    return featuredGames.map((featuredGame) => ({
      ...featuredGame,
      game: featuredGame.game
        ? this.withGameBlockMetadata(
            featuredGame.game,
            restrictions,
            responsibleGamingRestriction,
          )
        : featuredGame.game,
    }));
  }

  async getFeaturedGame(id: string, tenantId: string) {
    const featuredGame = await this.prisma.featuredGame.findFirst({
      where: {
        id,
        tenantId,
      },
      include: {
        game: {
          select: {
            id: true,
            title: true,
            producerId: true,
            thumbnails: true,
            category: true,
            devices: true,
            producer: {
              select: {
                name: true,
              },
            },
          },
        },
      },
    });

    if (!featuredGame?.game) {
      return featuredGame;
    }

    const restrictions = await this.getMergedRestrictions(tenantId);

    return {
      ...featuredGame,
      game: this.withGameBlockMetadata(featuredGame.game, restrictions, null),
    };
  }

  addFeatureGame(dto: CreateFeaturedGameDto) {
    return this.prisma.$transaction(async (tx) => {
      const [maxResult, total] = await Promise.all([
        tx.featuredGame.aggregate({
          where: { tenantId: dto.tenantId },
          _max: { position: true },
        }),
        tx.featuredGame.count({ where: { tenantId: dto.tenantId } }),
      ]);
      const base = maxResult._max.position ?? total;
      const nextPosition = base + 1;

      return tx.featuredGame.create({
        data: {
          ...dto,
          position: nextPosition,
        },
      });
    });
  }

  removeFeatureGame(featuredGameId: string) {
    return this.prisma.featuredGame.delete({
      where: { id: featuredGameId },
    });
  }

  async reorderFeaturedGames(
    tenantId: string,
    items: { id: string; position: number }[],
  ) {
    if (!items.length) {
      throw new BadRequestException('Items must not be empty');
    }

    const featuredGames = await this.prisma.featuredGame.findMany({
      where: { tenantId },
      select: { id: true, position: true, createdAt: true },
      orderBy: [{ position: 'asc' }, { createdAt: 'desc' }],
    });

    if (!featuredGames.length) return [];

    const existingIds = new Set(featuredGames.map((game) => game.id));
    const seenIds = new Set<string>();
    const seenPositions = new Set<number>();

    for (const item of items) {
      if (!existingIds.has(item.id)) {
        throw new BadRequestException(
          `Featured game does not belong to tenant: ${item.id}`,
        );
      }
      if (seenIds.has(item.id)) {
        throw new BadRequestException(`Duplicate featured game id: ${item.id}`);
      }
      if (seenPositions.has(item.position)) {
        throw new BadRequestException(
          `Duplicate position provided: ${item.position}`,
        );
      }
      seenIds.add(item.id);
      seenPositions.add(item.position);
    }

    const orderedProvided = [...items].sort(
      (left, right) => left.position - right.position,
    );
    // Items missing in the request are appended at the end preserving current order.
    const missing = featuredGames.filter((game) => !seenIds.has(game.id));
    missing.sort((left, right) => {
      const leftPosition = left.position ?? Number.MAX_SAFE_INTEGER;
      const rightPosition = right.position ?? Number.MAX_SAFE_INTEGER;
      if (leftPosition !== rightPosition) return leftPosition - rightPosition;
      return right.createdAt.getTime() - left.createdAt.getTime();
    });

    const orderedIds = [
      ...orderedProvided.map((item) => item.id),
      ...missing.map((item) => item.id),
    ];
    const updates = orderedIds.map((id, index) => ({
      id,
      position: index + 1,
    }));

    await this.prisma.$transaction(
      updates.map((item) =>
        this.prisma.featuredGame.update({
          where: { id: item.id },
          data: { position: item.position },
        }),
      ),
    );

    return this.getFeaturedGames(tenantId);
  }
}
