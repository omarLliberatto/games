import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '@db/prisma/prisma.service';
import { CreateSessionForUserParams } from '../dtos/sessions-bets/create-session-for-user';
import { BetWinRequest, RequestTransaction } from '../types/hooks/bet-win';
import { BetType } from '@prisma/client';
import {
  RollbackBetRequest,
  RollbackBetRequestTransaction,
} from '../types/hooks/rollback';

@Injectable()
export class SessionsBetsRepository {
  constructor(private prisma: PrismaService) {}

  async getPlayer(playerId: string) {
    return this.prisma.player.findFirst({
      where: { id: playerId },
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
    type: BetType,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const existingBet = await tx.sessionBet.findFirst({
        where: {
          externalId: transaction.id,
        },
      });

      if (existingBet) return existingBet;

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
          amount,
          currency: payload.currency,
          externalId: transaction.id,
          type,
          status: 'OK',
          reason: null,
        },
      });

      const balanceChange = type === BetType.WIN ? amount : -amount;
      const newBalance = player.balance + balanceChange;

      Logger.log(`${type} ${sessionBet.id}: ${amount} - BALANCE ${newBalance}`);

      await tx.player.update({
        where: { id: player.id },
        data: { balance: newBalance },
      });

      return sessionBet;
    });
  }

  async handleBet(payload: BetWinRequest, transaction: RequestTransaction) {
    return this.handleTransaction(payload, transaction, BetType.BET);
  }

  async handleWin(payload: BetWinRequest, transaction: RequestTransaction) {
    return this.handleTransaction(payload, transaction, BetType.WIN);
  }

  async handleRollback(transaction: RollbackBetRequestTransaction) {
    return this.prisma.$transaction(async (tx) => {
      const bet = await tx.sessionBet.findFirst({
        include: { session: true },
        where: {
          externalId: transaction.original_id,
        },
      });

      if (!bet) throw new NotFoundException('Bet not found');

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
      const balanceChange = bet.type === BetType.WIN ? -bet.amount : bet.amount;
      const newBalance = player.balance + balanceChange;

      Logger.warn(
        `ROLLBACK ${updatedBet.type} ${updatedBet.id}: ${updatedBet.amount} - BALANCE ${newBalance}`,
      );

      await tx.player.update({
        where: { id: player.id },
        data: { balance: newBalance >= 0 ? newBalance : 0 },
      });

      return updatedBet;
    });
  }
}
