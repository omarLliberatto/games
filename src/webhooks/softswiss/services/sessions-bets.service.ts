import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { SessionsBetsRepository } from '../repositories/sessions-bets.repository';

import { FinishRoundRequest } from '../types/betwin/finish';
import { RollbackBetRequest } from '../types/betwin/rollback';

import { BetWinRequest } from '../types/betwin/bet-win';
import {
  SessionTransactionType,
  GameSessionTransaction,
  ClientType,
  PlayerGameSession,
} from '@prisma/client';
import { GamesRepository } from 'src/games/games.repository';
import { Decimal } from '@prisma/client/runtime/library';

@Injectable()
export class SessionsBetsService {
  constructor(
    private gamesRepository: GamesRepository,
    private sessionsBetsRepository: SessionsBetsRepository,
  ) {}

  async getPlayerBalance(playerId: string, currency: string) {
    const balance = await this.sessionsBetsRepository.getPlayerBalance(
      playerId,
      currency,
    );
    if (balance === null)
      throw new NotFoundException('Received balance is null');
    return { balance: balance.toString() };
  }

  async handleBetWin(
    data: BetWinRequest,
    playerIp: string,
    clientType: ClientType,
  ) {
    const beforePlayerBalance =
      await this.sessionsBetsRepository.getPlayerBalance(
        data.player_id,
        data.currency,
      );

    try {
      const totalBetAmount = data.transactions.reduce((acc, transaction) => {
        if (
          transaction.type.trim().toUpperCase() === SessionTransactionType.WIN
        )
          return acc;
        return acc + Number(transaction.amount);
      }, 0);

      if (beforePlayerBalance < totalBetAmount)
        throw new BadRequestException({
          isRaw: true,
          body: {
            code: 'invalid_argument',
            msg: 'Player has not enough funds to process an action',
            meta: {
              api_code: '100',
              balance: beforePlayerBalance.toString(),
            },
          },
        });

      // 1. Cambiado a inicialización con null para mejor tipado y claridad
      let linkedSession: PlayerGameSession | null = null;

      if (!data.session_payload) {
        const lastSession =
          await this.sessionsBetsRepository.getLastTodayPlayerSessionForGame(
            data.game_id,
            data.player_id,
          );

        if (!lastSession) {
          const game = await this.gamesRepository.findByExternalId(
            data.game_id,
          );
          if (!game) throw new NotFoundException('Game not found');

          const session = await this.gamesRepository.createSessionForPlayer({
            gameId: game.id,
            playerId: data.player_id,
            playerIp: playerIp,
            clientType: clientType,
          });
          data.session_payload = session.id;
          linkedSession = session; // ASIGNACIÓN EN ESTA RAMA
        } else {
          linkedSession = lastSession; // ASIGNACIÓN EN ESTA RAMA
          data.session_payload = lastSession.id;
        }
      } else {
        // 2. RAMA FALTANTE: Cargar la sesión si ya se proporcionó el payload/ID
        // Asumo que tienes un método para cargar la sesión por su ID.
        const sessionById = await this.sessionsBetsRepository.findSessionById(
          data.session_payload,
        );

        // Si no se encuentra la sesión con el ID proporcionado, se lanza excepción.
        if (!sessionById) {
          throw new NotFoundException(
            `Session not found with ID ${data.session_payload}`,
          );
        }
        linkedSession = sessionById; // ASIGNACIÓN EN ESTA RAMA
      }

      // 3. Modificamos la comprobación a '!' ya que linkedSession ya no es '!'
      if (!linkedSession)
        throw new NotFoundException(
          `Not found session for game ${data.game_id}`,
        );

      const handledTransactions: GameSessionTransaction[] = [];
      let currentBalance = new Decimal(beforePlayerBalance);

      for (const transaction of data.transactions) {
        let result: GameSessionTransaction | null = null;
        if (transaction.type.toUpperCase() === SessionTransactionType.BET) {
          result = await this.sessionsBetsRepository.handleBet(
            data,
            transaction,
            linkedSession,
            Number(currentBalance),
          );
        }
        if (transaction.type.toUpperCase() === SessionTransactionType.WIN) {
          result = await this.sessionsBetsRepository.handleWin(
            data,
            transaction,
            linkedSession,
            Number(currentBalance),
          );
        }

        if (result) {
          handledTransactions.push(result);
          currentBalance = new Decimal(result.balanceAfter);
        }
      }
      // No necesitamos volver a llamar al servicio de balances si ya tenemos el balance final
      const finalBalance = currentBalance.toString();

      return {
        balance: finalBalance,
        round_id_casino: data.round_id,
        transactions: handledTransactions.map((bet) => {
          return {
            id: bet.externalId,
            id_casino: bet.id,
            processed_at: bet.createdAt.toISOString(),
            bonus_amount:
              bet.type === 'BET'
                ? bet.betAmount.toString()
                : bet.winAmount.toString(),
          };
        }),
      };
    } catch (error) {
      console.warn('CATCH ERROR BETWIN');
      console.error(error);
      throw error; // Recomiendo re-lanzar el error para que sea manejado por NestJS
    }
  }

  async handleRollback(data: RollbackBetRequest) {
    const handledTransactions: GameSessionTransaction[] = [];

    for (const transaction of data.transactions) {
      handledTransactions.push(
        await this.sessionsBetsRepository.handleRollback(data, transaction),
      );
    }

    const currentPlayerBalance = await this.getPlayerBalance(
      data.player_id,
      data.currency,
    );
    return {
      balance: currentPlayerBalance.balance,
      round_id_casino: data.round_id,
      transactions: handledTransactions.map((bet) => {
        return {
          id: bet.rollbackId,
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
    return await this.getPlayerBalance(data.player_id, data.currency);
  }
}
