import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  ClientType,
  GameSessionTransaction,
  PlayerGameSession,
  SessionTransactionType,
} from '@prisma/client';

import { GameRestrictionsService } from '@common/services/game-restrictions.service';
import { PlayersService } from '@common/services/players.service';
import {
  mapClientTypeToRestrictionDeviceType,
  type RestrictionDeviceType,
} from '@common/types/device-type';
import { GamesRepository } from 'src/games/games.repository';

import {
  SessionsBetsRepository,
  type HandledTransactionResult,
  type PendingWinResult,
  type RollbackTransactionResult,
} from '../repositories/sessions-bets.repository';
import { BetWinRequest } from '../types/betwin/bet-win';
import { FinishRoundRequest } from '../types/betwin/finish';
import { RollbackBetRequest } from '../types/betwin/rollback';
import {
  RoundFinishedEventPayload,
  RoundFinishedEventsService,
} from './round-finished-events.service';
import { RolloverEventsService } from './rollover-events.service';

@Injectable()
export class SessionsBetsService {
  private readonly logger = new Logger(SessionsBetsService.name);

  constructor(
    private gamesRepository: GamesRepository,
    private sessionsBetsRepository: SessionsBetsRepository,
    private roundFinishedEvents: RoundFinishedEventsService,
    private rolloverEvents: RolloverEventsService,
    private gameRestrictionsService: GameRestrictionsService,
    private playersService: PlayersService,
  ) {}

  async getPlayerBalance(playerId: string, currency: string) {
    const balance = await this.sessionsBetsRepository.getPlayerBalance(
      playerId,
      currency,
    );
    if (balance === null)
      throw new NotFoundException('Received balance is null');
    return { balance: balance };
  }

  async handleBetWin(
    data: BetWinRequest,
    playerIp: string,
    clientType: ClientType,
  ) {
    try {
      let linkedSession: PlayerGameSession | null = null;
      let tenantId: string | null = null;
      let pendingSessionCreation: {
        gameId: string;
        tenantId: string;
        restrictionDeviceType: RestrictionDeviceType;
      } | null = null;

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

          const playerData = await this.playersService.getPlayerData(
            data.player_id,
          );
          tenantId = playerData.tenantId;
          pendingSessionCreation = {
            gameId: game.id,
            tenantId: playerData.tenantId,
            restrictionDeviceType:
              mapClientTypeToRestrictionDeviceType(clientType),
          };
        } else {
          linkedSession = lastSession;
          tenantId = lastSession.tenantId;
        }
      } else {
        const sessionById = await this.sessionsBetsRepository.findSessionById(
          data.session_payload,
        );

        // Si no se encuentra la sesión con el ID proporcionado, se lanza excepción.
        if (!sessionById) {
          throw new NotFoundException(
            `Session not found with ID ${data.session_payload}`,
          );
        }
        linkedSession = sessionById;
        tenantId = sessionById.tenantId;
      }

      if (!tenantId) {
        throw new NotFoundException(
          `Not found session for game ${data.game_id}`,
        );
      }

      const exclusionCheck =
        await this.gamesRepository.isGameExcludedByExternalId(
          data.game_id,
          tenantId,
        );

      if (exclusionCheck.isExcluded) {
        throw new ForbiddenException({
          isRaw: true,
          body: {
            code: 'game_excluded',
            msg: exclusionCheck.reason || 'Game is excluded for this tenant',
            meta: {
              api_code: '403',
            },
          },
        });
      }

      if (this.hasBetTransactions(data)) {
        const playerData = await this.playersService.getPlayerData(
          data.player_id,
        );
        this.playersService.assertKycLevelOneApproved(
          playerData.verificationLevel,
        );

        const globalStatus =
          await this.gameRestrictionsService.getTenantGlobalStatus(tenantId);

        if (globalStatus.allGamesBlocked) {
          throw this.buildAllGamesBlockedException();
        }

        const resolvedRestrictionDeviceType = this.resolveRestrictionDeviceType(
          linkedSession,
          pendingSessionCreation,
        );

        this.logger.log(
          `[BET ACCESS CHECK] player=${data.player_id} game=${linkedSession?.gameId ?? pendingSessionCreation?.gameId} ` +
            `session=${linkedSession?.id ?? 'pending'} restrictionDeviceType=${resolvedRestrictionDeviceType}`,
        );

        const accessCheck = await this.gameRestrictionsService.checkGameAccess(
          tenantId,
          {
            gameId: linkedSession?.gameId ?? pendingSessionCreation?.gameId,
            playerId: data.player_id,
            deviceType: resolvedRestrictionDeviceType,
          },
        );

        this.logger.log(
          `[BET ACCESS RESULT] player=${data.player_id} game=${linkedSession?.gameId ?? pendingSessionCreation?.gameId} ` +
            `session=${linkedSession?.id ?? 'pending'} allowed=${accessCheck.allowed} ` +
            `reason="${accessCheck.reason || 'n/a'}"`,
        );

        if (!accessCheck.allowed) {
          throw this.buildGameRestrictedException(accessCheck.reason);
        }
      }

      if (!linkedSession && pendingSessionCreation) {
        linkedSession = await this.gamesRepository.createSessionForPlayer({
          gameId: pendingSessionCreation.gameId,
          playerId: data.player_id,
          playerIp: playerIp,
          clientType: clientType,
          restrictionDeviceType: pendingSessionCreation.restrictionDeviceType,
          tenantId: pendingSessionCreation.tenantId,
        });
      }

      if (!linkedSession) {
        throw new NotFoundException(
          `Not found session for game ${data.game_id}`,
        );
      }

      data.session_payload = linkedSession.id;

      const beforePlayerBalance =
        await this.sessionsBetsRepository.getPlayerBalance(
          data.player_id,
          data.currency,
        );

      const totalBetAmount = data.transactions.reduce((acc, transaction) => {
        if (
          transaction.type.trim().toUpperCase() === SessionTransactionType.WIN
        )
          return acc;
        return acc + Number(transaction.amount);
      }, 0);

      if (Number(beforePlayerBalance) < totalBetAmount)
        throw new BadRequestException({
          isRaw: true,
          body: {
            code: 'invalid_argument',
            msg: 'Player has not enough funds to process an action',
            meta: {
              api_code: '100',
              balance: beforePlayerBalance,
            },
          },
        });

      const handledTransactions: GameSessionTransaction[] = [];
      const pendingWins: PendingWinResult[] = [];
      let currentBalance = beforePlayerBalance;

      const bets: BetWinRequest['transactions'] = [];
      const wins: BetWinRequest['transactions'] = [];
      const others: BetWinRequest['transactions'] = [];

      for (const transaction of data.transactions) {
        const type = transaction.type?.toUpperCase();
        if (type === SessionTransactionType.BET) {
          bets.push(transaction);
        } else if (type === SessionTransactionType.WIN) {
          wins.push(transaction);
        } else {
          others.push(transaction);
        }
      }

      const orderedTransactions = [...bets, ...wins, ...others];

      for (const transaction of orderedTransactions) {
        let result: HandledTransactionResult | null = null;
        if (transaction.type.toUpperCase() === SessionTransactionType.BET) {
          result = await this.sessionsBetsRepository.handleBet(
            data,
            transaction,
            linkedSession,
            currentBalance,
          );

          if (result.created && result.transaction.status === 'OK') {
            const payload =
              await this.sessionsBetsRepository.buildRolloverEventPayload(
                result.transaction,
                'BET',
              );

            if (!payload) {
              this.logger.warn(
                `Rollover payload not found for bet ${result.transaction.externalId}`,
              );
            } else {
              await this.rolloverEvents.publish(payload);
            }
          }
        }
        if (transaction.type.toUpperCase() === SessionTransactionType.WIN) {
          const winResult = await this.sessionsBetsRepository.handleWin(
            data,
            transaction,
            linkedSession,
            currentBalance,
          );
          if ('pending' in winResult) {
            pendingWins.push(winResult);
          } else {
            result = winResult;
          }
        }

        if (result) {
          handledTransactions.push(result.transaction);
          currentBalance =
            result.finalBalance ?? result.transaction.balanceAfter.toFixed(12);
        }
      }
      // No necesitamos volver a llamar al servicio de balances si ya tenemos el balance final
      const finalBalance = currentBalance;

      return {
        balance: finalBalance,
        round_id_casino: data.round_id,
        transactions: [
          ...handledTransactions.map((bet) => {
            return {
              id: bet.externalId,
              id_casino: bet.id,
              processed_at: bet.createdAt.toISOString(),
              bonus_amount:
                bet.type === 'BET'
                  ? bet.betAmount.toFixed(12)
                  : bet.winAmount.toFixed(12),
            };
          }),
          ...pendingWins.map((pending) => {
            return {
              id: pending.pendingWin.externalId,
              id_casino: pending.pendingWin.id,
              processed_at: pending.pendingWin.createdAt.toISOString(),
              bonus_amount: pending.pendingWin.amount.toFixed(12),
            };
          }),
        ],
      };
    } catch (error) {
      if (error?.response?.data) {
        console.error(error.response.data);
      }
      throw error;
    }
  }

  async handleRollback(data: RollbackBetRequest) {
    const handledTransactions: GameSessionTransaction[] = [];

    for (const transaction of data.transactions) {
      const result: RollbackTransactionResult =
        await this.sessionsBetsRepository.handleRollback(data, transaction);

      handledTransactions.push(result.transaction);

      if (
        result.rollbackApplied &&
        result.transaction.type === SessionTransactionType.BET
      ) {
        const payload =
          await this.sessionsBetsRepository.buildRolloverEventPayload(
            result.transaction,
            'BET_REVERSAL',
          );

        if (!payload) {
          this.logger.warn(
            `Rollover payload not found for rollback ${result.transaction.externalId}`,
          );
        } else {
          await this.rolloverEvents.publish(payload);
        }
      }
    }
    const lastBalance = await this.sessionsBetsRepository.getPlayerBalance(
      data.player_id,
      data.currency,
    );

    return {
      balance: lastBalance,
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
    let finishResult: { count: number } | undefined;
    try {
      finishResult = await this.sessionsBetsRepository.handleRoundFinish(data);
    } catch {
      this.logger.warn('Round to finish not found. Returning player`s balance');
    }

    if (finishResult?.count) {
      const roundData =
        await this.sessionsBetsRepository.getRoundFinishEventData(
          data.round_id,
          data.session_payload,
          data.currency,
        );

      if (!roundData) {
        this.logger.warn(
          `Round finish data not found for round ${data.round_id} and session ${data.session_payload}`,
        );
      } else {
        const payload: RoundFinishedEventPayload = {
          playerId: roundData.playerId,
          tenantId: roundData.tenantId,
          roundId: data.round_id,
          sessionId: data.session_payload,
          currency: data.currency,
          gameId: roundData.gameId,
          providerId: roundData.providerId ?? undefined,
          totalBet: roundData.totalBet.toNumber(),
          totalWin: roundData.totalWin.toNumber(),
          finishedAt: new Date().toISOString(),
        };

        await this.roundFinishedEvents.publish(payload);
      }
    }

    return await this.getPlayerBalance(data.player_id, data.currency);
  }

  private hasBetTransactions(data: BetWinRequest) {
    return data.transactions.some(
      (transaction) =>
        transaction.type?.trim().toUpperCase() === SessionTransactionType.BET,
    );
  }

  private buildAllGamesBlockedException() {
    return new ForbiddenException({
      isRaw: true,
      body: {
        code: 'all_games_blocked',
        msg: 'All games are blocked for this tenant',
        meta: {
          api_code: '403',
        },
      },
    });
  }

  private resolveRestrictionDeviceType(
    linkedSession: PlayerGameSession | null,
    pendingSessionCreation: {
      gameId: string;
      tenantId: string;
      restrictionDeviceType: RestrictionDeviceType;
    } | null,
  ): RestrictionDeviceType {
    if (linkedSession?.restrictionDeviceType) {
      return linkedSession.restrictionDeviceType;
    }

    if (pendingSessionCreation?.restrictionDeviceType) {
      return pendingSessionCreation.restrictionDeviceType;
    }

    if (linkedSession) {
      return mapClientTypeToRestrictionDeviceType(linkedSession.clientType);
    }

    return 'desktop';
  }

  private buildGameRestrictedException(reason?: string) {
    return new ForbiddenException({
      isRaw: true,
      body: {
        code: 'game_restricted',
        msg: reason || 'Game is restricted',
        meta: {
          api_code: '403',
        },
      },
    });
  }
}
