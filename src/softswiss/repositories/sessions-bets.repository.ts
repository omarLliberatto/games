import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '@db/prisma/prisma.service';
import { CreateSessionForUserParams } from '../dtos/sessions-bets/create-session-for-user';
import { BetWinRequest, RequestTransaction } from '../types/hooks/bet-win';
import { BetType } from '@prisma/client';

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

  async handleBet(payload: BetWinRequest, transaction: RequestTransaction) {
    return this.prisma.$transaction(async (tx) => {
      const player = await tx.player.findUnique({
        where: { id: payload.player_id },
      });

      if (!player) throw new NotFoundException('Player not found');

      const bet = await tx.sessionBet.create({
        data: {
          gameId: payload.game_id,
          roundId: payload.round_id,
          sessionId: payload.session_payload,
          amount: Number(transaction.amount),
          currency: payload.currency,
          externalId: transaction.id,
          type: BetType.BET,
          status: 'OK',
          reason: null,
        },
      });

      const newBalance = player.balance - bet.amount;
      await tx.player.update({
        where: { id: player.id },
        data: { balance: newBalance },
      });

      return bet;
    });
  }

  async handleWin(payload: BetWinRequest, transaction: RequestTransaction) {
    return this.prisma.$transaction(async (tx) => {
      const player = await tx.player.findUnique({
        where: { id: payload.player_id },
      });

      if (!player) throw new NotFoundException('Player not found');

      const bet = await tx.sessionBet.create({
        data: {
          gameId: payload.game_id,
          roundId: payload.round_id,
          sessionId: payload.session_payload,
          amount: Number(transaction.amount),
          currency: payload.currency,
          externalId: transaction.id,
          type: BetType.WIN,
          status: 'OK',
          reason: null,
        },
      });

      const newBalance = player.balance + bet.amount;
      await tx.player.update({
        where: { id: player.id },
        data: { balance: newBalance },
      });

      return bet;
    });
  }
}
