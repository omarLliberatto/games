import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigType } from '@nestjs/config';
import {
  GameSessionTransaction,
  PendingGameWin,
  PlayerGameSession,
  Prisma,
  SessionTransactionType,
} from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';
import { endOfDay, startOfDay } from 'date-fns';

import {
  WalletsInternalService,
  WalletTransactionResponse,
} from '@common/services/wallets-internal.service';
import { PrismaService } from '@db/prisma/prisma.service';
import { config } from 'src/config';

import { BetWinRequest, RequestTransaction } from '../types/betwin/bet-win';
import { FinishRoundRequest } from '../types/betwin/finish';
import {
  RollbackBetRequest,
  RollbackBetRequestTransaction,
} from '../types/betwin/rollback';
import {
  RolloverEventPayload,
  RolloverEventType,
} from '../types/rollover-event';

export const NOT_APPLICABLE_WALLET_KEY = 'NOT-APPLICABLE';

export interface HandledTransactionResult {
  transaction: GameSessionTransaction;
  created: boolean;
  appliedWins?: GameSessionTransaction[];
  finalBalance?: string;
}

export interface RollbackTransactionResult {
  transaction: GameSessionTransaction;
  rollbackApplied: boolean;
}

export interface PendingWinResult {
  pending: true;
  pendingWin: PendingGameWin;
}

type CashPromoAmounts = {
  betAmountCash: string;
  betAmountPromo: string;
  winAmountCash: string;
  winAmountPromo: string;
};

@Injectable()
export class SessionsBetsRepository {
  private readonly logger = new Logger(SessionsBetsRepository.name);

  constructor(
    private prisma: PrismaService,
    private walletsService: WalletsInternalService,
    @Inject(config.KEY) private env: ConfigType<typeof config>,
  ) {}

  async getPlayerBalance(playerId: string, currency: string) {
    const balanceResponse = await this.walletsService.getBalance(
      playerId,
      currency,
    );

    const balance = this.walletsService.extractBalance(balanceResponse);

    if (balance === null)
      throw new NotFoundException('Player wallet not found');
    return balance;
  }

  async findSessionById(id: string) {
    return this.prisma.playerGameSession.findFirst({
      where: { id: id },
    });
  }

  async getLastTodayPlayerSessionForGame(gameId: string, playerId: string) {
    const now = new Date();

    return this.prisma.playerGameSession.findFirst({
      where: {
        playerId,
        game: { externalId: gameId },
        createdAt: {
          lte: endOfDay(now),
          gte: startOfDay(now),
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  private async handleTransaction(
    payload: BetWinRequest,
    transaction: RequestTransaction,
    type: SessionTransactionType,
    session: PlayerGameSession,
    currentBalance?: string,
  ): Promise<HandledTransactionResult | PendingWinResult> {
    return this.prisma.$transaction(async (tx) => {
      const existingBet = await tx.gameSessionTransaction.findFirst({
        where: { externalId: transaction.id },
      });

      const amounts = {
        betAmount: type === 'BET' ? transaction.amount : '0',
        winAmount: type === 'WIN' ? transaction.amount : '0',
      };

      if (existingBet) {
        if (existingBet.status !== 'TOMBSTONED')
          return { transaction: existingBet, created: false };
        // When rollback comes before bet/win request
        const updated = await tx.gameSessionTransaction.update({
          where: { id: existingBet.id },
          data: {
            type,
            ...amounts,
            status: 'ROLLED_BACK',
            roundFinished: !!payload.finished,
          },
        });
        return { transaction: updated, created: false };
      }
      const beforeBalance =
        currentBalance ??
        (await this.getPlayerBalance(payload.player_id, payload.currency));
      const amount = transaction.amount;
      let afterBalance: string = beforeBalance;
      let walletTx: WalletTransactionResponse | undefined;
      let betWalletId: string | undefined;

      if (type === 'WIN') {
        betWalletId = await this.getBetWalletIdForRound(
          tx,
          payload.session_payload,
          payload.round_id,
        );

        if (!betWalletId) {
          const pendingWin = await this.enqueuePendingWin(
            tx,
            payload,
            transaction,
            session,
          );
          return { pending: true, pendingWin };
        }
      }

      if (type === 'WIN' || type === 'BET') {
        walletTx = await this.walletsService.transactionSimulate(
          session.tenantId,
          {
            playerId: payload.player_id,
            amount,
            type,
            referenceId: transaction.id,
            gameId: payload.game_id,
            roundId: payload.round_id,
            ...(betWalletId ? { walletId: betWalletId } : {}),
          },
        );

        afterBalance =
          this.walletsService.extractBalance(walletTx) ?? beforeBalance;
      }

      const sessionBet = await tx.gameSessionTransaction.create({
        data: {
          roundId: payload.round_id,
          externalId: transaction.id,
          playerIp: session.playerIp,
          playerCountry: session.playerCountry,
          walletId: walletTx?.id ?? NOT_APPLICABLE_WALLET_KEY,
          session: {
            connect: { id: payload.session_payload },
          },
          roundFinished: !!payload.finished,

          type,
          ...amounts,
          ...this.resolveCashPromoAmounts(type, amount, walletTx?.type),
          status: 'OK',
          currency: payload.currency,
          balanceBefore: beforeBalance,
          balanceAfter: afterBalance,
        },
      });

      if (type === 'WIN') {
        await tx.pendingGameWin.deleteMany({
          where: { externalId: transaction.id },
        });
      }

      let appliedWins: GameSessionTransaction[] | undefined;
      let finalBalance: string | undefined;

      if (type === 'BET' && this.isValidWalletId(walletTx?.id)) {
        const applyResult = await this.applyPendingWinsForRound(
          tx,
          payload,
          session,
          walletTx?.id,
          afterBalance,
        );
        appliedWins = applyResult.appliedWins;
        finalBalance = applyResult.finalBalance;
      }

      return {
        transaction: sessionBet,
        created: true,
        appliedWins,
        finalBalance,
      };
    });
  }

  async handleBet(
    payload: BetWinRequest,
    transaction: RequestTransaction,
    session: PlayerGameSession,
    currentBalance?: string,
  ) {
    const result = await this.handleTransaction(
      payload,
      transaction,
      SessionTransactionType.BET,
      session,
      currentBalance,
    );
    if ('pending' in result) {
      throw new NotFoundException('Unexpected pending win in BET handler');
    }
    return result;
  }

  async handleWin(
    payload: BetWinRequest,
    transaction: RequestTransaction,
    session: PlayerGameSession,
    currentBalance?: string,
  ) {
    return this.handleTransaction(
      payload,
      transaction,
      SessionTransactionType.WIN,
      session,
      currentBalance,
    );
  }

  private async getBetWalletIdForRound(
    tx: Prisma.TransactionClient,
    sessionId: string,
    roundId: string,
  ) {
    const bet = await tx.gameSessionTransaction.findFirst({
      where: {
        sessionId,
        roundId,
        type: SessionTransactionType.BET,
        status: 'OK',
      },
      orderBy: { createdAt: 'asc' },
      select: { walletId: true },
    });

    if (!this.isValidWalletId(bet?.walletId)) return null;
    return bet?.walletId ?? null;
  }

  private isValidWalletId(walletId?: string) {
    if (!walletId) return false;
    if (walletId === '-' || walletId === NOT_APPLICABLE_WALLET_KEY)
      return false;
    return true;
  }

  private async enqueuePendingWin(
    tx: Prisma.TransactionClient,
    payload: BetWinRequest,
    transaction: RequestTransaction,
    session: PlayerGameSession,
  ) {
    const existing = await tx.pendingGameWin.findUnique({
      where: { externalId: transaction.id },
    });
    if (existing) return existing;

    return tx.pendingGameWin.create({
      data: {
        externalId: transaction.id,
        roundId: payload.round_id,
        sessionId: payload.session_payload,
        playerId: payload.player_id,
        tenantId: session.tenantId,
        currency: payload.currency,
        amount: new Decimal(transaction.amount),
        gameExternalId: payload.game_id,
        roundFinished: !!payload.finished,
      },
    });
  }

  private async applyPendingWinsForRound(
    tx: Prisma.TransactionClient,
    payload: BetWinRequest,
    session: PlayerGameSession,
    walletId: string | undefined,
    startingBalance: string,
  ) {
    const pendingWins = await tx.pendingGameWin.findMany({
      where: {
        sessionId: payload.session_payload,
        roundId: payload.round_id,
      },
      orderBy: { createdAt: 'asc' },
    });

    if (pendingWins.length === 0 || !walletId) {
      return { appliedWins: [], finalBalance: startingBalance };
    }

    const roundAlreadyFinished = await tx.gameSessionTransaction.findFirst({
      where: {
        sessionId: payload.session_payload,
        roundId: payload.round_id,
        roundFinished: true,
      },
      select: { id: true },
    });

    let currentBalance = startingBalance;
    const appliedWins: GameSessionTransaction[] = [];

    for (const pending of pendingWins) {
      const existing = await tx.gameSessionTransaction.findFirst({
        where: { externalId: pending.externalId },
      });
      if (existing) {
        await tx.pendingGameWin.delete({ where: { id: pending.id } });
        continue;
      }

      const walletTx = await this.walletsService.transactionSimulate(
        session.tenantId,
        {
          playerId: pending.playerId,
          amount: pending.amount.toFixed(12),
          type: 'WIN',
          referenceId: pending.externalId,
          gameId: pending.gameExternalId,
          roundId: pending.roundId,
          walletId,
        },
      );

      const afterBalance =
        this.walletsService.extractBalance(walletTx) ?? currentBalance;

      const winTx = await tx.gameSessionTransaction.create({
        data: {
          roundId: pending.roundId,
          externalId: pending.externalId,
          playerIp: session.playerIp,
          playerCountry: session.playerCountry,
          walletId: walletTx.id,
          session: {
            connect: { id: pending.sessionId },
          },
          roundFinished: pending.roundFinished || !!roundAlreadyFinished,
          type: SessionTransactionType.WIN,
          betAmount: '0',
          winAmount: pending.amount.toFixed(12),
          ...this.resolveCashPromoAmounts(
            SessionTransactionType.WIN,
            pending.amount.toFixed(12),
            walletTx.type,
          ),
          status: 'OK',
          currency: pending.currency,
          balanceBefore: currentBalance,
          balanceAfter: afterBalance,
        },
      });

      appliedWins.push(winTx);
      currentBalance = afterBalance;

      await tx.pendingGameWin.delete({ where: { id: pending.id } });
    }

    return { appliedWins, finalBalance: currentBalance };
  }

  private resolveCashPromoAmounts(
    type: SessionTransactionType,
    amount: string,
    walletType?: string | null,
  ): CashPromoAmounts {
    const isBet = type === SessionTransactionType.BET;
    const isWin = type === SessionTransactionType.WIN;
    const bucket = this.classifyWalletBucket(walletType);

    // When the wallet type is unknown we leave both cash and promo at 0 to
    // avoid silently inflating GGR real. The total `betAmount`/`winAmount`
    // columns are still recorded by the caller, so legacy KPIs are intact;
    // only the new cash/promo split is skipped for that row.
    const cashTarget = bucket === 'cash';
    const promoTarget = bucket === 'promo';

    return {
      betAmountCash: isBet && cashTarget ? amount : '0',
      betAmountPromo: isBet && promoTarget ? amount : '0',
      winAmountCash: isWin && cashTarget ? amount : '0',
      winAmountPromo: isWin && promoTarget ? amount : '0',
    };
  }

  private classifyWalletBucket(
    walletType: string | null | undefined,
  ): 'cash' | 'promo' | null {
    if (walletType === 'BONUS') return 'promo';
    if (
      walletType === 'REAL' ||
      walletType === 'REAL_USED' ||
      walletType === 'REAL_UNUSED'
    ) {
      return 'cash';
    }
    this.logger.warn(
      `Unknown walletType=${String(walletType)} when classifying cash/promo bucket; row will not contribute to cash/promo split`,
    );
    return null;
  }

  async handleRollback(
    payload: RollbackBetRequest,
    transaction: RollbackBetRequestTransaction,
  ): Promise<RollbackTransactionResult> {
    return this.prisma.$transaction(async (tx) => {
      let bet = await tx.gameSessionTransaction.findFirst({
        include: { session: true },
        where: { externalId: transaction.original_id },
      });

      if (!bet) {
        // When rollback comes before bet/win request
        let lastSession: PlayerGameSession | undefined;

        if (!payload.session_payload) {
          lastSession = await this.getLastTodayPlayerSessionForGame(
            payload.game_id,
            payload.player_id,
          );

          if (!lastSession)
            throw new NotFoundException(
              'Player has not active session for game',
            );
        }

        const sessionToUse =
          lastSession ||
          (await this.prisma.playerGameSession.findUnique({
            where: { id: payload.session_payload },
          }));
        if (!sessionToUse)
          throw new NotFoundException('Player has not active session for game');

        const currentBalance = await this.getPlayerBalance(
          payload.player_id,
          payload.currency,
        );

        const tombstoned = await this.prisma.gameSessionTransaction.create({
          data: {
            playerIp: sessionToUse.playerIp,
            playerCountry: sessionToUse.playerCountry,
            walletId: NOT_APPLICABLE_WALLET_KEY,
            roundId: payload.round_id,
            sessionId: sessionToUse.id,
            betAmount: 0,
            winAmount: 0,
            balanceBefore: currentBalance,
            balanceAfter: currentBalance,
            balanceAfterRollback: currentBalance,
            currency: payload.currency,
            roundFinished: !!payload.finished,

            type: 'BET',
            status: 'TOMBSTONED',
            rollbackId: transaction.id,
            externalId: transaction.original_id,
          },
        });
        return { transaction: tombstoned, rollbackApplied: false };
      }

      if (bet.status === 'ROLLED_BACK') {
        return { transaction: bet, rollbackApplied: false };
      }

      let updatedBet = await tx.gameSessionTransaction.update({
        where: { externalId: transaction.original_id },
        data: {
          status: 'ROLLED_BACK',
          rollbackId: transaction.id,
        },
        include: { session: true },
      });

      var transactionWalletId: string;
      let transactionResponse: WalletTransactionResponse;

      if (bet.type === 'WIN' || bet.type === 'BET') {
        const reversalType =
          bet.type === 'WIN' ? 'WIN_REVERSAL' : 'BET_REVERSAL';
        const amount = bet.type === 'WIN' ? bet.winAmount : bet.betAmount;

        if (updatedBet.walletId !== NOT_APPLICABLE_WALLET_KEY) {
          transactionWalletId = updatedBet.walletId;
        }

        transactionResponse = await this.walletsService.transactionSimulate(
          updatedBet.session.tenantId,
          {
            playerId: payload.player_id,
            amount: amount.toString(),
            type: reversalType,
            referenceId: transaction.id,
            gameId: payload.game_id,
            roundId: payload.round_id,
            walletId: transactionWalletId,
          },
        );

        const responseBalance = new Decimal(transactionResponse.balance);

        updatedBet = await tx.gameSessionTransaction.update({
          where: { externalId: transaction.original_id },
          data: { balanceAfterRollback: responseBalance },
          include: { session: true },
        });
      }

      return { transaction: updatedBet, rollbackApplied: true };
    });
  }

  async handleRoundFinish(payload: FinishRoundRequest) {
    return this.prisma.gameSessionTransaction.updateMany({
      where: {
        roundId: payload.round_id,
        sessionId: payload.session_payload,
        roundFinished: false,
      },
      data: { roundFinished: true },
    });
  }

  async buildRolloverEventPayload(
    transaction: GameSessionTransaction,
    type: RolloverEventType,
  ): Promise<RolloverEventPayload | null> {
    const session = await this.prisma.playerGameSession.findUnique({
      where: { id: transaction.sessionId },
      select: {
        playerId: true,
        tenantId: true,
        gameId: true,
        game: {
          select: {
            aggregatorId: true,
            category: true,
          },
        },
      },
    });
    this.logger.log(
      `[SOFTSWISS ROLLOVER] session resolved ${JSON.stringify({
        sessionId: transaction.sessionId,
        playerId: session?.playerId ?? null,
        tenantId: session?.tenantId ?? null,
        gameId: session?.gameId ?? null,
      })}`,
    );
    if (!session) {
      return null;
    }

    const cashAmount = transaction.betAmountCash.toNumber();
    const promoAmount = transaction.betAmountPromo.toNumber();
    const walletType =
      cashAmount > 0 ? 'REAL' : promoAmount > 0 ? 'BONUS' : undefined;

    return {
      playerId: session.playerId,
      tenantId: session.tenantId,
      currency: transaction.currency,
      gameId: session.gameId,
      gameCategory: session.game?.category ?? null,
      providerId: session.game?.aggregatorId ?? null,
      roundId: transaction.roundId,
      transactionId: transaction.externalId,
      type,
      amount: transaction.betAmount.toNumber(),
      finishedAt: transaction.updatedAt.toISOString(),
      ...(walletType !== undefined && { walletType }),
    };
  }

  async getRoundFinishEventData(
    roundId: string,
    sessionId: string,
    currency: string,
  ) {
    const session = await this.prisma.playerGameSession.findUnique({
      where: { id: sessionId },
      select: {
        id: true,
        playerId: true,
        tenantId: true,
        gameId: true,
        game: {
          select: {
            aggregatorId: true,
          },
        },
      },
    });

    if (!session) {
      return null;
    }

    const baseWhere = {
      roundId,
      sessionId,
      currency,
      status: 'OK' as const,
    };

    const [betSum, winSum] = await Promise.all([
      this.prisma.gameSessionTransaction.aggregate({
        where: {
          ...baseWhere,
          type: SessionTransactionType.BET,
        },
        _sum: { betAmount: true },
      }),
      this.prisma.gameSessionTransaction.aggregate({
        where: {
          ...baseWhere,
          type: SessionTransactionType.WIN,
        },
        _sum: { winAmount: true },
      }),
    ]);

    return {
      playerId: session.playerId,
      tenantId: session.tenantId,
      gameId: session.gameId,
      providerId: session.game?.aggregatorId ?? null,
      totalBet: betSum._sum.betAmount ?? new Decimal(0),
      totalWin: winSum._sum.winAmount ?? new Decimal(0),
    };
  }
}
