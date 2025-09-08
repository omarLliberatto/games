import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '@db/prisma/prisma.service';
import { CreateSessionForUserParams } from '../dtos/sessions-bets/create-session-for-user';
import { BetWinRequest, RequestTransaction } from '../types/betwin/bet-win';
import {
  SessionTransactionType,
  PlayerGameSession,
  Prisma,
  PrismaClient,
} from '@prisma/client';
import {
  RollbackBetRequest,
  RollbackBetRequestTransaction,
} from '../types/betwin/rollback';
import { FinishRoundRequest } from '../types/betwin/finish';

@Injectable()
export class SessionsBetsRepository {
  constructor(private prisma: PrismaService) {}

  async getPlayer(playerId: string) {
    return this.prisma.player.findFirst({
      where: { id: playerId },
    });
  }

  async updatePlayerBalance(
    transaction: Prisma.TransactionClient,
    playerId: string,
    balance: number,
  ) {
    return transaction.player.update({
      where: { id: playerId },
      data: { balance: balance >= 0 ? Number(balance.toFixed(12)) : 0 },
    });
  }

  async createSessionForPlayer(data: CreateSessionForUserParams) {
    return this.prisma.playerSession.create({
      data: {
        gameId: data.gameId,
        playerIp: data.playerIp,
        clientType: data.clientType,
        playerId: data.playerId,
      },
    });
  }

  async getLastPlayerSessionForGame(gameId: string, playerId: string) {
    return this.prisma.playerSession.findFirst({
      where: {
        gameId,
        playerId,
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  private async handleTransaction(
    payload: BetWinRequest,
    transaction: RequestTransaction,
    type: SessionTransactionType,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const existingBet = await tx.sessionBet.findFirst({
        where: {
          externalId: transaction.id,
        },
      });

      if (existingBet) {
        if (existingBet.status !== 'ROLLED_BACK') return existingBet;
        // When rollback comes before bet/win request
        return this.prisma.sessionBet.update({
          where: { id: existingBet.id },
          data: {
            amount: Number(transaction.amount),
            type,
          },
        });
      }

      const player = await tx.player.findUnique({
        where: { id: payload.player_id },
      });

      if (!player) {
        throw new NotFoundException('Player not found');
      }

      const amount = Number(transaction.amount);

      const sessionBet = await tx.sessionBet.create({
        data: {
          gameId: payload.game_id,
          roundId: payload.round_id,
          sessionId: payload.session_payload,
          roundFinished: payload.finished || false,
          amount,
          currency: payload.currency,
          externalId: transaction.id,
          type,
          status: 'OK',
          reason: null,
        },
      });

      const balanceChange =
        type === SessionTransactionType.WIN ? amount : -amount;
      const newBalance = player.balance + balanceChange;

      await this.updatePlayerBalance(tx, player.id, newBalance);

      return sessionBet;
    });
  }

  async handleBet(payload: BetWinRequest, transaction: RequestTransaction) {
    return this.handleTransaction(
      payload,
      transaction,
      SessionTransactionType.BET,
    );
  }

  async handleWin(payload: BetWinRequest, transaction: RequestTransaction) {
    return this.handleTransaction(
      payload,
      transaction,
      SessionTransactionType.WIN,
    );
  }

  async handleRollback(
    payload: RollbackBetRequest,
    transaction: RollbackBetRequestTransaction,
  ) {
    return this.prisma.$transaction(async (tx) => {
      let bet = await tx.sessionBet.findFirst({
        include: { session: true },
        where: {
          externalId: transaction.original_id,
        },
      });

      if (!bet) {
        // When rollback comes before bet/win request
        let lastSession: PlayerGameSession | undefined;

        if (!payload.session_payload) {
          lastSession = await this.getLastPlayerSessionForGame(
            payload.game_id,
            payload.player_id,
          );

          if (!lastSession)
            throw new NotFoundException(
              'Player has not active session for game',
            );
        }

        return this.prisma.sessionBet.create({
          data: {
            gameId: payload.game_id,
            roundId: payload.round_id,
            sessionId: payload.session_payload || lastSession.id,
            amount: 0,
            roundFinished: payload.finished || false,
            currency: payload.currency,
            externalId: transaction.original_id,
            type: 'BET',
            status: 'ROLLED_BACK',
            reason: transaction.id,
          },
        });
      }

      const updatedBet = await tx.sessionBet.update({
        where: {
          externalId: transaction.original_id,
        },
        data: {
          status: 'ROLLED_BACK',
          reason: transaction.id,
        },
      });

      const player = await tx.player.findUnique({
        where: { id: bet.session.playerId },
      });
      const balanceChange =
        bet.type === SessionTransactionType.WIN ? -bet.amount : bet.amount;
      let newBalance = player.balance + balanceChange;
      newBalance = newBalance >= 0 ? Number(newBalance.toFixed(12)) : 0;

      await this.updatePlayerBalance(tx, player.id, newBalance);

      return updatedBet;
    });
  }

  async handleRoundFinish(payload: FinishRoundRequest) {
    return this.prisma.sessionBet.updateMany({
      where: {
        roundId: payload.round_id,
        sessionId: payload.session_payload,
      },
      data: { roundFinished: true },
    });
  }
}
