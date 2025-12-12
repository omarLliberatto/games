import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '@db/prisma/prisma.service';
import { BetWinRequest, RequestTransaction } from '../types/betwin/bet-win';
import {
  SessionTransactionType,
  PlayerGameSession,
} from '@prisma/client';
import {
  RollbackBetRequest,
  RollbackBetRequestTransaction,
} from '../types/betwin/rollback';
import { FinishRoundRequest } from '../types/betwin/finish';

import { endOfDay, startOfDay } from 'date-fns';
import { WalletsInternalService } from '@common/services/wallets-internal.service';
import { ConfigType } from '@nestjs/config';
import { config } from 'src/config';

@Injectable()
export class SessionsBetsRepository {
  constructor(
    private prisma: PrismaService,
    private walletsService: WalletsInternalService,
    @Inject(config.KEY) private env: ConfigType<typeof config>,
  ) { }

  private get tenantId() {
    return this.env.tenant.DEFAULT_ID;
  }

  async getPlayerBalance(playerId: string, currency: string) {
    const balanceResponse = await this.walletsService.getBalance(
      playerId,
      currency,
    );

    console.log('GOT WALLET FROM WALLETS SERVICE', balanceResponse)

    const balance = this.walletsService.extractBalance(balanceResponse);

    console.log('EXTRACTED BALANCE', balance)
    console.log('---------------------------')
    if (balance === null)
      throw new NotFoundException('Player wallet not found');

    return balance;
  }

  async findSessionById(id: string) {
    return this.prisma.playerGameSession.findFirst({
      where: { id: id }
    })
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
      const beforeBalance = await this.getPlayerBalance(
        payload.player_id,
        payload.currency,
      );
      const amount = Number(transaction.amount);
      let afterBalance: number = beforeBalance;

      console.log({
        tenant: this.tenantId,
        body: {
          playerId: payload.player_id,
          amount,
          type,
          referenceId: transaction.id,
          gameId: payload.game_id,
          roundId: payload.round_id,
        }

      })

      if (type === 'WIN' || type === 'BET') {
        const walletTx = await this.walletsService.transactionSimulate(
          this.tenantId,
          {
            playerId: payload.player_id,
            amount,
            type,
            referenceId: transaction.id,
            gameId: payload.game_id,
            roundId: payload.round_id,
          }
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

        return this.prisma.gameSessionTransaction.create({
          data: {
            playerIp: sessionToUse.playerIp,
            playerCountry: sessionToUse.playerCountry,
            roundId: payload.round_id,
            sessionId: sessionToUse.id,
            betAmount: 0,
            winAmount: 0,
            balanceBefore: currentBalance,
            balanceAfter: currentBalance,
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

      if (bet.type === 'WIN' || bet.type === 'BET') {
        const reversalType =
          bet.type === 'WIN' ? 'WIN_REVERSAL' : 'BET_REVERSAL';
        const amount =
          bet.type === 'WIN'
            ? Number(bet.winAmount)
            : Number(bet.betAmount);

        await this.walletsService.transactionSimulate(
          this.tenantId,
          {
            playerId: payload.player_id,
            amount,
            type: reversalType,
            referenceId: transaction.id,
            gameId: payload.game_id,
            roundId: payload.round_id,
          }
        );
      }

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
