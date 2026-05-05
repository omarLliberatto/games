import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  ClientType,
  Game,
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
import {
  buildResponsibleGamingRestrictedException,
  getResponsibleGamingRestriction,
} from '@common/utils/responsible-gaming-restriction';
import { GamesRepository } from 'src/games/games.repository';
import { EventPublisherService } from 'src/submodules/sm-play-common/services/event-publisher.service';
import { SqsEventTypes } from 'src/submodules/sm-play-common/types/sqs-event-types';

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
    private eventPublisher: EventPublisherService,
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
      this.logger.log(
        `[SOFTSWISS BETWIN] start ${JSON.stringify({
          gameId: data.game_id,
          playerId: data.player_id,
          roundId: data.round_id,
          sessionPayload: data.session_payload,
          currency: data.currency,
          playerIp,
          clientType,
          transactions: data.transactions?.map((transaction) => ({
            id: transaction.id,
            type: transaction.type,
            amount: transaction.amount,
            betType: transaction.bet_type,
          })),
        })}`,
      );

      let linkedSession: PlayerGameSession | null = null;
      let resolvedGame: Game | null = null;
      let tenantId: string | null = null;
      let pendingSessionCreation: {
        gameId: string;
        tenantId: string;
        restrictionDeviceType: RestrictionDeviceType;
      } | null = null;
      if (!data.session_payload) {
        this.logger.log(
          `[SOFTSWISS BETWIN] no session_payload, resolving last session ${JSON.stringify(
            {
              gameId: data.game_id,
              playerId: data.player_id,
            },
          )}`,
        );

        const lastSession =
          await this.sessionsBetsRepository.getLastTodayPlayerSessionForGame(
            data.game_id,
            data.player_id,
          );

        if (!lastSession) {
          resolvedGame = await this.gamesRepository.findByExternalId(
            data.game_id,
          );
          if (!resolvedGame) throw new NotFoundException('Game not found');

          const playerData = await this.playersService.getPlayerData(
            data.player_id,
          );
          tenantId = playerData.tenantId;
          pendingSessionCreation = {
            gameId: resolvedGame.id,
            tenantId: playerData.tenantId,
            restrictionDeviceType:
              mapClientTypeToRestrictionDeviceType(clientType),
          };

          this.logger.log(
            `[SOFTSWISS BETWIN] pending session creation ${JSON.stringify({
              gameId: pendingSessionCreation.gameId,
              gameExternalId: data.game_id,
              tenantId: pendingSessionCreation.tenantId,
              restrictionDeviceType:
                pendingSessionCreation.restrictionDeviceType,
            })}`,
          );
        } else {
          linkedSession = lastSession;
          tenantId = lastSession.tenantId;

          this.logger.log(
            `[SOFTSWISS BETWIN] linked last session ${JSON.stringify({
              sessionId: linkedSession.id,
              gameId: linkedSession.gameId,
              tenantId,
              restrictionDeviceType: linkedSession.restrictionDeviceType,
            })}`,
          );
        }
      } else {
        this.logger.log(
          `[SOFTSWISS BETWIN] resolving session by payload ${JSON.stringify({
            sessionPayload: data.session_payload,
          })}`,
        );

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

        this.logger.log(
          `[SOFTSWISS BETWIN] linked payload session ${JSON.stringify({
            sessionId: linkedSession.id,
            gameId: linkedSession.gameId,
            tenantId,
            restrictionDeviceType: linkedSession.restrictionDeviceType,
          })}`,
        );
      }

      if (!tenantId) {
        throw new NotFoundException(
          `Not found session for game ${data.game_id}`,
        );
      }

      if (!resolvedGame) {
        resolvedGame = await this.gamesRepository.findByExternalId(
          data.game_id,
        );
      }

      if (!resolvedGame) {
        throw new NotFoundException('Game not found');
      }

      this.logger.log(
        `[SOFTSWISS BETWIN] game resolved ${JSON.stringify({
          gameId: resolvedGame.id,
          gameExternalId: resolvedGame.externalId,
          tenantId,
        })}`,
      );

      const exclusionCheck =
        await this.gamesRepository.isGameExcludedByExternalId(
          data.game_id,
          tenantId,
        );

      this.logger.log(
        `[SOFTSWISS BETWIN] exclusion check ${JSON.stringify({
          gameExternalId: data.game_id,
          tenantId,
          isExcluded: exclusionCheck.isExcluded,
          reason: exclusionCheck.reason,
        })}`,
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
        this.logger.log(
          `[SOFTSWISS BETWIN] checking bet restrictions ${JSON.stringify({
            playerId: data.player_id,
            tenantId,
            gameId: linkedSession?.gameId ?? pendingSessionCreation?.gameId,
          })}`,
        );

        const playerData = await this.playersService.getPlayerData(
          data.player_id,
        );
        const responsibleGamingRestriction =
          getResponsibleGamingRestriction(playerData);

        if (responsibleGamingRestriction) {
          throw buildResponsibleGamingRestrictedException(
            responsibleGamingRestriction,
          );
        }

        this.playersService.assertKycLevelOneApproved(
          playerData.verificationLevel,
        );

        const globalStatus =
          await this.gameRestrictionsService.getTenantGlobalStatus(tenantId);

        if (globalStatus.allGamesBlocked) {
          throw this.buildAllGamesBlockedException();
        }

        this.logger.log(
          `[SOFTSWISS BETWIN] tenant global status ${JSON.stringify({
            tenantId,
            allGamesBlocked: globalStatus.allGamesBlocked,
          })}`,
        );

        const resolvedRestrictionDeviceType = this.resolveRestrictionDeviceType(
          linkedSession,
          pendingSessionCreation,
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
        this.logger.log(
          `[SOFTSWISS BETWIN] creating linked session ${JSON.stringify({
            gameId: pendingSessionCreation.gameId,
            playerId: data.player_id,
            tenantId: pendingSessionCreation.tenantId,
            playerIp,
            clientType,
            restrictionDeviceType: pendingSessionCreation.restrictionDeviceType,
          })}`,
        );

        linkedSession = await this.gamesRepository.createSessionForPlayer({
          gameId: pendingSessionCreation.gameId,
          playerId: data.player_id,
          playerIp: playerIp,
          clientType: clientType,
          restrictionDeviceType: pendingSessionCreation.restrictionDeviceType,
          tenantId: pendingSessionCreation.tenantId,
        });

        this.logger.log(
          `[SOFTSWISS BETWIN] linked session created ${JSON.stringify({
            sessionId: linkedSession.id,
            gameId: linkedSession.gameId,
            tenantId: linkedSession.tenantId,
          })}`,
        );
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

      this.logger.log(
        `[SOFTSWISS BETWIN] balance before processing ${JSON.stringify({
          playerId: data.player_id,
          currency: data.currency,
          beforePlayerBalance,
          totalBetAmount,
          sessionId: linkedSession.id,
        })}`,
      );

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

      this.logger.log(
        `[SOFTSWISS BETWIN] ordered transactions ${JSON.stringify({
          betCount: bets.length,
          winCount: wins.length,
          otherCount: others.length,
          orderedTransactionIds: orderedTransactions.map(
            (transaction) => transaction.id,
          ),
        })}`,
      );

      for (const transaction of orderedTransactions) {
        let result: HandledTransactionResult | null = null;
        this.logger.log(
          `[SOFTSWISS BETWIN] processing transaction ${JSON.stringify({
            transactionId: transaction.id,
            type: transaction.type,
            amount: transaction.amount,
            currentBalance,
          })}`,
        );

        if (transaction.type.toUpperCase() === SessionTransactionType.BET) {
          result = await this.executePlayerGameTransaction(
            () =>
              this.sessionsBetsRepository.handleBet(
                data,
                transaction,
                linkedSession,
                currentBalance,
              ),
            {
              playerId: data.player_id,
              tenantId: linkedSession.tenantId,
              gameId: resolvedGame.id,
              gameName: resolvedGame.title,
              roundId: data.round_id,
              sessionId: linkedSession.id,
              provider: 'softswiss',
              providerTransactionId: transaction.id,
            },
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
          const winResult = await this.executePlayerGameTransaction(
            () =>
              this.sessionsBetsRepository.handleWin(
                data,
                transaction,
                linkedSession,
                currentBalance,
              ),
            {
              playerId: data.player_id,
              tenantId: linkedSession.tenantId,
              gameId: resolvedGame.id,
              gameName: resolvedGame.title,
              roundId: data.round_id,
              sessionId: linkedSession.id,
              provider: 'softswiss',
              providerTransactionId: transaction.id,
            },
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
          this.logger.log(
            `[SOFTSWISS BETWIN] transaction handled ${JSON.stringify({
              transactionId: transaction.id,
              casinoTransactionId: result.transaction.id,
              type: result.transaction.type,
              status: result.transaction.status,
              created: result.created,
              currentBalance,
            })}`,
          );
        }
      }
      // No necesitamos volver a llamar al servicio de balances si ya tenemos el balance final
      const finalBalance = currentBalance;

      this.logger.log(
        `[SOFTSWISS BETWIN] completed ${JSON.stringify({
          playerId: data.player_id,
          roundId: data.round_id,
          sessionId: linkedSession.id,
          handledTransactionCount: handledTransactions.length,
          pendingWinCount: pendingWins.length,
          finalBalance,
        })}`,
      );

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
      if (
        error &&
        typeof error === 'object' &&
        'response' in error &&
        error.response &&
        typeof error.response === 'object' &&
        'data' in error.response
      ) {
        this.logger.error(
          `[SOFTSWISS BETWIN] axios error ${JSON.stringify({
            responseData: error.response.data,
          })}`,
        );
      }
      this.logger.error(
        `[SOFTSWISS BETWIN] failed ${JSON.stringify({
          playerId: data.player_id,
          gameId: data.game_id,
          roundId: data.round_id,
          sessionPayload: data.session_payload,
          error:
            error instanceof Error
              ? { name: error.name, message: error.message }
              : error,
        })}`,
      );
      throw error;
    }
  }

  async handleRollback(data: RollbackBetRequest) {
    const handledTransactions: GameSessionTransaction[] = [];
    const resolvedGame = await this.gamesRepository.findByExternalId(
      data.game_id,
    );
    const session = await this.sessionsBetsRepository.findSessionById(
      data.session_payload,
    );

    if (!resolvedGame) {
      throw new NotFoundException('Game not found');
    }

    for (const transaction of data.transactions) {
      const result: RollbackTransactionResult =
        await this.executePlayerGameTransaction(
          () => this.sessionsBetsRepository.handleRollback(data, transaction),
          {
            playerId: data.player_id,
            tenantId: session?.tenantId ?? '',
            gameId: resolvedGame.id,
            gameName: resolvedGame.title,
            roundId: data.round_id,
            sessionId: data.session_payload,
            provider: 'softswiss',
            providerTransactionId: transaction.id,
          },
        );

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

  private async executePlayerGameTransaction<T>(
    operation: () => Promise<T>,
    context: {
      playerId: string;
      tenantId: string;
      gameId: string;
      gameName: string;
      roundId: string;
      sessionId?: string;
      provider: string;
      providerTransactionId?: string;
    },
  ) {
    try {
      return await operation();
    } catch (error) {
      if (this.shouldPublishPlayerTransactionError(error)) {
        await this.publishPlayerGameTransactionError(context, error);
      }

      throw error;
    }
  }

  private shouldPublishPlayerTransactionError(error: unknown) {
    if (!(error instanceof Error)) {
      return false;
    }

    if (!(error instanceof HttpException)) {
      return true;
    }

    const status = error.getStatus();
    return status >= 400 && status < 500;
  }

  private getTransactionErrorReason(error: unknown) {
    if (!(error instanceof Error)) {
      return 'Unknown transaction processing error';
    }

    if (error instanceof HttpException) {
      const response = error.getResponse();

      if (typeof response === 'string') {
        return response;
      }

      if (response && typeof response === 'object') {
        const responseBody = response as Record<string, unknown>;

        if (typeof responseBody.message === 'string') {
          return responseBody.message;
        }

        if (typeof responseBody.msg === 'string') {
          return responseBody.msg;
        }

        if (
          responseBody.body &&
          typeof responseBody.body === 'object' &&
          typeof (responseBody.body as Record<string, unknown>).msg === 'string'
        ) {
          return (responseBody.body as Record<string, string>).msg;
        }
      }
    }

    return error.message;
  }

  private async publishPlayerGameTransactionError(
    context: {
      playerId: string;
      tenantId: string;
      gameId: string;
      gameName: string;
      roundId: string;
      sessionId?: string;
      provider: string;
      providerTransactionId?: string;
    },
    error: unknown,
  ) {
    if (!context.playerId || !context.tenantId || !context.gameId) {
      return;
    }

    await this.eventPublisher.publish(
      SqsEventTypes.PLAYER_GAME_TRANSACTION_ERROR,
      {
        playerId: context.playerId,
        tenantId: context.tenantId,
        category: 'GAME',
        severity: 'WARNING',
        title: 'Error en transacción de juego',
        message: 'Ocurrió un error al procesar una transacción de juego.',
        sourceService: 'games-ms',
        metadata: {
          gameId: context.gameId,
          gameName: context.gameName,
          roundId: context.roundId,
          sessionId: context.sessionId,
          reason: this.getTransactionErrorReason(error),
          provider: context.provider,
          providerTransactionId: context.providerTransactionId,
        },
      },
    );
  }
}
