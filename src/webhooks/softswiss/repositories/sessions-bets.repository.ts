import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '@db/prisma/prisma.service';
import { BetWinRequest, RequestTransaction } from '../types/betwin/bet-win';
import {
  SessionTransactionType,
  PlayerGameSession,
  Prisma,
} from '@prisma/client';
import {
  RollbackBetRequest,
  RollbackBetRequestTransaction,
} from '../types/betwin/rollback';
import { FinishRoundRequest } from '../types/betwin/finish';

import { MockPlayersService } from '@common/mock/mock-players.service';
import { endOfDay, startOfDay } from 'date-fns';

@Injectable()
export class SessionsBetsRepository {
  constructor(
    private prisma: PrismaService,
    private playersService: MockPlayersService,
  ) {}

  async getPlayer(playerId: string) {
    return this.playersService.getBalance(playerId);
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
  ) {
    return this.prisma.$transaction(async (tx) => {
      const existingBet = await tx.gameSessionTransaction.findFirst({
        where: { externalId: transaction.id },
      });

      const amounts = {
        betAmount: type === 'BET' ? Number(transaction.amount) : 0,
        winAmount: type === 'WIN' ? Number(transaction.amount) : 0,
      };

      if (existingBet) {
        if (existingBet.status !== 'TOMBSTONED') return existingBet;
        // When rollback comes before bet/win request
        return this.prisma.gameSessionTransaction.update({
          where: { id: existingBet.id },
          data: {
            type,
            ...amounts,
            status: 'ROLLED_BACK',
            roundFinished: !!payload.finished,
          },
        });
      }
      const player = await this.playersService.getById(payload.player_id);
      if (!player) throw new NotFoundException('Player not found');

      const beforeBalance = player.balance;
      const amount = Number(transaction.amount);
      let afterBalance: number = 0;

      if (type === 'WIN')
        afterBalance = this.playersService.addAmountToBalance(
          player.id,
          amount,
        ).balance;
      if (type === 'BET')
        afterBalance = this.playersService.substractAmountToBalance(
          player.id,
          amount,
        ).balance;

      const sessionBet = await tx.gameSessionTransaction.create({
        data: {
          roundId: payload.round_id,
          externalId: transaction.id,
          playerIp: session.playerIp,
          playerCountry: session.playerCountry,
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
      return sessionBet;
    });
  }

  async handleBet(payload: BetWinRequest, transaction: RequestTransaction, session: PlayerGameSession) {
    return this.handleTransaction(
      payload,
      transaction,
      SessionTransactionType.BET,
      session,
    );
  }

  async handleWin(payload: BetWinRequest, transaction: RequestTransaction, session: PlayerGameSession) {
    return this.handleTransaction(
      payload,
      transaction,
      SessionTransactionType.WIN,
      session,
    );
  }

  async handleRollback(
    payload: RollbackBetRequest,
    transaction: RollbackBetRequestTransaction,
  ) {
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

        const player = await this.playersService.getById(payload.player_id);
        if (!player) throw new NotFoundException('Player not found');

        return this.prisma.gameSessionTransaction.create({
          data: {
            playerIp: lastSession.playerIp,
            playerCountry: lastSession.playerCountry,
            roundId: payload.round_id,
            sessionId: payload.session_payload || lastSession.id,
            betAmount: 0,
            winAmount: 0,
            balanceBefore: player.balance,
            balanceAfter: player.balance,
            currency: payload.currency,
            roundFinished: !!payload.finished,

            type: 'BET',
            status: 'TOMBSTONED',
            rollbackId: transaction.id,
            externalId: transaction.original_id,
          },
        });
      }

      const updatedBet = await tx.gameSessionTransaction.update({
        where: { externalId: transaction.original_id },
        data: {
          status: 'ROLLED_BACK',
          rollbackId: transaction.id,
        },
      });

      if (bet.type === 'WIN')
        this.playersService.substractAmountToBalance(
          payload.player_id,
          Number(bet.winAmount),
        );

      if (bet.type === 'BET')
        this.playersService.addAmountToBalance(
          payload.player_id,
          Number(bet.betAmount),
        );

      return updatedBet;
    });
  }

  async handleRoundFinish(payload: FinishRoundRequest) {
    return this.prisma.gameSessionTransaction.updateMany({
      where: {
        roundId: payload.round_id,
        sessionId: payload.session_payload,
      },
      data: { roundFinished: true },
    });
  }
}
