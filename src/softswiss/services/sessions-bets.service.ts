import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { SessionsBetsRepository } from '../repositories/sessions-bets.repository';
import { BetWinRequest } from '../types/betwin/bet-win';
import { BetType, SessionBet } from '@prisma/client';
import { RollbackBetRequest } from '../types/betwin/rollback';
import { FinishRoundRequest } from '../types/betwin/finish';

@Injectable()
export class SessionsBetsService {
  constructor(private sessionsBetsRepository: SessionsBetsRepository) {}

  async getPlayerBalance(playerId: string) {
    const player = await this.sessionsBetsRepository.getPlayer(playerId);

    if (!player) throw new NotFoundException('Player not found');

    return {
      balance: player.balance.toString(),
    };
  }

  async handleBetWin(data: BetWinRequest) {
    const currentPlayerBalance = await this.getPlayerBalance(data.player_id);
    const totalBetAmount = data.transactions.reduce((acc, transaction) => {
      if (transaction.type.toUpperCase() === BetType.WIN) return acc;
      return acc + Number(transaction.amount);
    }, 0);

    if (Number(currentPlayerBalance.balance) < totalBetAmount)
      throw new BadRequestException({
        isRaw: true,
        body: {
          code: 'invalid_argument',
          msg: 'Player has not enough funds to process an action',
          meta: {
            api_code: '100',
            balance: currentPlayerBalance.balance,
          },
        },
      });

    if (!data.session_payload) {
      const lastSession =
        await this.sessionsBetsRepository.getLastPlayerSessionForGame(
          data.game_id,
          data.player_id,
        );

      data.session_payload = lastSession.id;
    }

    if (!data.session_payload)
      throw new NotFoundException(`Not found session for game ${data.game_id}`);

    const handledTransactions: SessionBet[] = [];

    for (const transaction of data.transactions) {
      if (transaction.type.toUpperCase() === BetType.BET) {
        handledTransactions.push(
          await this.sessionsBetsRepository.handleBet(data, transaction),
        );
      }
      if (transaction.type.toUpperCase() === BetType.WIN) {
        handledTransactions.push(
          await this.sessionsBetsRepository.handleWin(data, transaction),
        );
      }
    }

    const player = await this.getPlayerBalance(data.player_id);

    return {
      balance: player.balance.toString(),
      round_id_casino: data.round_id,
      transactions: handledTransactions.map((bet) => {
        return {
          id: bet.externalId,
          bonus_amount: bet.amount.toString(),
          id_casino: bet.id,
          processed_at: bet.createdAt.toISOString(),
        };
      }),
    };
  }

  async handleRollback(data: RollbackBetRequest) {
    const handledTransactions: SessionBet[] = [];

    for (const transaction of data.transactions) {
      handledTransactions.push(
        await this.sessionsBetsRepository.handleRollback(data, transaction),
      );
    }

    const currentPlayerBalance = await this.getPlayerBalance(data.player_id);
    return {
      balance: currentPlayerBalance.balance,
      round_id_casino: data.round_id,
      transactions: handledTransactions.map((bet) => {
        return {
          id: bet.reason,
          id_casino: bet.id,
          processed_at: bet.updatedAt.toISOString(),
        };
      }),
    };
  }

  async handleRoundFinish(data: FinishRoundRequest) {
    try {
      await this.sessionsBetsRepository.handleRoundFinish(data);
    } catch {
      Logger.warn('Round to finish not found. Returning player`s balance');
    }
    return await this.getPlayerBalance(data.player_id);
  }
}
