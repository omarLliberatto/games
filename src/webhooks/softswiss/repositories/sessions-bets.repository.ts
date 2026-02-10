import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigType } from '@nestjs/config';
import {
  GameSessionTransaction,
  PlayerGameSession,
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
import { RolloverEventPayload, RolloverEventType } from '../types/rollover-event';

export const NOT_APPLICABLE_WALLET_KEY = 'NOT-APPLICABLE';

export interface HandledTransactionResult {
  transaction: GameSessionTransaction;
  created: boolean;
}

export interface RollbackTransactionResult {
  transaction: GameSessionTransaction;
  rollbackApplied: boolean;
}

@Injectable()
export class SessionsBetsRepository {
  constructor(
    private prisma: PrismaService,
    private walletsService: WalletsInternalService,
    @Inject(config.KEY) private env: ConfigType<typeof config>,
  ) { }

  async getPlayerBalance(playerId: string, currency: string) {
    const lastTxBalanceResponse =
      await this.walletsService.getLastTransactionBalance(
        playerId,
        currency,
      );

    const lastTxBalance =
      this.walletsService.extractBalance(lastTxBalanceResponse);

    if (lastTxBalance !== null) {
      return lastTxBalance;
    }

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
  ): Promise<HandledTransactionResult> {
    return this.prisma.$transaction(async (tx) => {
      const existingBet = await tx.gameSessionTransaction.findFirst({
        where: { externalId: transaction.id },
      });

      const amounts = {
        betAmount: type === 'BET' ? transaction.amount : "0",
        winAmount: type === 'WIN' ? transaction.amount : "0",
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
      let walletTx: WalletTransactionResponse;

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
          walletId: walletTx.id,
          session: {
            connect: { id: payload.session_payload },
          },
          roundFinished: !!payload.finished,

          type,
          ...amounts,
          status: 'OK',
          currency: payload.currency,
          balanceBefore: beforeBalance,
          balanceAfter: afterBalance,
        },
      });
      return { transaction: sessionBet, created: true };
    });
  }

  async handleBet(
    payload: BetWinRequest,
    transaction: RequestTransaction,
    session: PlayerGameSession,
    currentBalance?: string,
  ) {
    return this.handleTransaction(
      payload,
      transaction,
      SessionTransactionType.BET,
      session,
      currentBalance,
    );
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
      let transactionResponse: WalletTransactionResponse 

      if (bet.type === 'WIN' || bet.type === 'BET') {
        const reversalType =
          bet.type === 'WIN' ? 'WIN_REVERSAL' : 'BET_REVERSAL';
        const amount =
          bet.type === 'WIN' ? bet.winAmount : bet.betAmount;

        if (updatedBet.walletId !== NOT_APPLICABLE_WALLET_KEY) {
          transactionWalletId = updatedBet.walletId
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

        const responseBalance = new Decimal(transactionResponse.balance)

        updatedBet = await tx.gameSessionTransaction.update({
          where: { externalId: transaction.original_id },
          data: { balanceAfterRollback: responseBalance },
          include: { session: true }
        })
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
          },
        },
      },
    });

    if (!session) {
      return null;
    }

    return {
      playerId: session.playerId,
      tenantId: session.tenantId,
      currency: transaction.currency,
      gameId: session.gameId,
      providerId: session.game?.aggregatorId ?? null,
      roundId: transaction.roundId,
      transactionId: transaction.externalId,
      type,
      amount: transaction.betAmount.toNumber(),
      finishedAt: transaction.updatedAt.toISOString(),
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
