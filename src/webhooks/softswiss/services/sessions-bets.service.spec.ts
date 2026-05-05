import { ForbiddenException } from '@nestjs/common';
import {
  ClientType,
  type Game,
  SessionTransactionType,
  type GameSessionTransaction,
  type PlayerGameSession,
} from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';

import { GameRestrictionsService } from '@common/services/game-restrictions.service';
import { PlayersService } from '@common/services/players.service';
import { GamesRepository } from 'src/games/games.repository';
import { EventPublisherService } from 'src/submodules/sm-play-common/services/event-publisher.service';

import { SessionsBetsRepository } from '../repositories/sessions-bets.repository';
import { BetWinRequest } from '../types/betwin/bet-win';
import { RoundFinishedEventsService } from './round-finished-events.service';
import { RolloverEventsService } from './rollover-events.service';
import { SessionsBetsService } from './sessions-bets.service';

describe('SessionsBetsService', () => {
  let service: SessionsBetsService;

  const gamesRepository = {
    createSessionForPlayer: jest.fn(),
    findByExternalId: jest.fn(),
    isGameExcludedByExternalId: jest.fn(),
  } as unknown as GamesRepository;

  const sessionsBetsRepository = {
    buildRolloverEventPayload: jest.fn(),
    findSessionById: jest.fn(),
    getLastTodayPlayerSessionForGame: jest.fn(),
    getPlayerBalance: jest.fn(),
    handleBet: jest.fn(),
    handleWin: jest.fn(),
  } as unknown as SessionsBetsRepository;

  const roundFinishedEvents = {} as RoundFinishedEventsService;

  const rolloverEvents = {
    publish: jest.fn(),
  } as unknown as RolloverEventsService;

  const eventPublisher = {
    publish: jest.fn(),
  } as unknown as EventPublisherService;

  const gameRestrictionsService = {
    checkGameAccess: jest.fn(),
    getTenantGlobalStatus: jest.fn(),
  } as unknown as GameRestrictionsService;

  const playersService = {
    getPlayerData: jest.fn(),
    assertKycLevelOneApproved: jest.fn(),
  } as unknown as PlayersService;

  beforeEach(() => {
    jest.clearAllMocks();
    gamesRepository.findByExternalId = jest.fn().mockResolvedValue(buildGame());
    (playersService.assertKycLevelOneApproved as jest.Mock).mockImplementation(
      (verificationLevel: string) => {
        if (verificationLevel === 'LEVEL_0') {
          throw new ForbiddenException(
            'KYC Level 1 approval is required before betting',
          );
        }
      },
    );

    service = new SessionsBetsService(
      gamesRepository,
      sessionsBetsRepository,
      roundFinishedEvents,
      rolloverEvents,
      eventPublisher,
      gameRestrictionsService,
      playersService,
    );
  });

  it('rejects BetWin with BET when tenant has all games blocked and session already exists', async () => {
    const request = buildBetWinRequest();
    const session = buildSession();

    sessionsBetsRepository.findSessionById = jest
      .fn()
      .mockResolvedValue(session);
    playersService.getPlayerData = jest.fn().mockResolvedValue({
      verificationLevel: 'LEVEL_1',
    });
    gamesRepository.isGameExcludedByExternalId = jest
      .fn()
      .mockResolvedValue({ isExcluded: false });
    gameRestrictionsService.getTenantGlobalStatus = jest
      .fn()
      .mockResolvedValue({ allGamesBlocked: true });

    await expect(
      service.handleBetWin(request, '127.0.0.1', ClientType.desktop),
    ).rejects.toMatchObject({
      response: {
        isRaw: true,
        body: {
          code: 'all_games_blocked',
          meta: {
            api_code: '403',
          },
        },
      },
    });

    expect(sessionsBetsRepository.getPlayerBalance).not.toHaveBeenCalled();
    expect(sessionsBetsRepository.handleBet).not.toHaveBeenCalled();
    expect(gamesRepository.createSessionForPlayer).not.toHaveBeenCalled();
  });

  it('keeps the current BetWin flow when tenant is not blocked', async () => {
    const request = buildBetWinRequest();
    const session = buildSession();
    const betTransaction = buildGameSessionTransaction();

    sessionsBetsRepository.findSessionById = jest
      .fn()
      .mockResolvedValue(session);
    playersService.getPlayerData = jest.fn().mockResolvedValue({
      verificationLevel: 'LEVEL_1',
    });
    gamesRepository.isGameExcludedByExternalId = jest
      .fn()
      .mockResolvedValue({ isExcluded: false });
    gameRestrictionsService.getTenantGlobalStatus = jest
      .fn()
      .mockResolvedValue({ allGamesBlocked: false });
    gameRestrictionsService.checkGameAccess = jest.fn().mockResolvedValue({
      allowed: true,
    });
    sessionsBetsRepository.getPlayerBalance = jest
      .fn()
      .mockResolvedValue('100.000000000000');
    sessionsBetsRepository.handleBet = jest.fn().mockResolvedValue({
      created: true,
      finalBalance: '90.000000000000',
      transaction: betTransaction,
    });
    sessionsBetsRepository.buildRolloverEventPayload = jest
      .fn()
      .mockResolvedValue(null);

    await expect(
      service.handleBetWin(request, '127.0.0.1', ClientType.desktop),
    ).resolves.toEqual({
      balance: '90.000000000000',
      round_id_casino: request.round_id,
      transactions: [
        {
          id: betTransaction.externalId,
          id_casino: betTransaction.id,
          processed_at: betTransaction.createdAt.toISOString(),
          bonus_amount: betTransaction.betAmount.toFixed(12),
        },
      ],
    });

    expect(gameRestrictionsService.getTenantGlobalStatus).toHaveBeenCalledWith(
      session.tenantId,
    );
    expect(gameRestrictionsService.checkGameAccess).toHaveBeenCalledWith(
      session.tenantId,
      {
        deviceType: 'mobile',
        gameId: session.gameId,
        playerId: request.player_id,
      },
    );
    expect(sessionsBetsRepository.getPlayerBalance).toHaveBeenCalledWith(
      request.player_id,
      request.currency,
    );
    expect(sessionsBetsRepository.handleBet).toHaveBeenCalledTimes(1);
  });

  it('accepts session_id in BetWin callbacks and normalizes session_payload', async () => {
    const request = buildBetWinRequest();
    const session = buildSession();
    const betTransaction = buildGameSessionTransaction();
    request.session_id = 'session-1';
    delete request.session_payload;

    sessionsBetsRepository.findSessionById = jest
      .fn()
      .mockResolvedValue(session);
    playersService.getPlayerData = jest.fn().mockResolvedValue({
      verificationLevel: 'LEVEL_1',
    });
    gamesRepository.isGameExcludedByExternalId = jest
      .fn()
      .mockResolvedValue({ isExcluded: false });
    gameRestrictionsService.getTenantGlobalStatus = jest
      .fn()
      .mockResolvedValue({ allGamesBlocked: false });
    gameRestrictionsService.checkGameAccess = jest.fn().mockResolvedValue({
      allowed: true,
    });
    sessionsBetsRepository.getPlayerBalance = jest
      .fn()
      .mockResolvedValue('100.000000000000');
    sessionsBetsRepository.handleBet = jest.fn().mockResolvedValue({
      created: true,
      finalBalance: '90.000000000000',
      transaction: betTransaction,
    });
    sessionsBetsRepository.buildRolloverEventPayload = jest
      .fn()
      .mockResolvedValue(null);

    await service.handleBetWin(request, '127.0.0.1', ClientType.desktop);

    expect(sessionsBetsRepository.findSessionById).toHaveBeenCalledWith(
      'session-1',
    );
    expect(request.session_payload).toBe('session-1');
    expect(sessionsBetsRepository.handleBet).toHaveBeenCalledWith(
      expect.objectContaining({
        session_id: 'session-1',
        session_payload: 'session-1',
      }),
      expect.any(Object),
      session,
      '100.000000000000',
    );
  });

  it('accepts session_id in round finish callbacks', async () => {
    const request = {
      currency: 'USD',
      player_id: 'player-1',
      round_id: 'round-1',
      session_id: 'session-1',
    };

    sessionsBetsRepository.handleRoundFinish = jest
      .fn()
      .mockResolvedValue({ count: 0 });
    sessionsBetsRepository.getPlayerBalance = jest
      .fn()
      .mockResolvedValue('100.000000000000');

    await expect(service.handleRoundFinish(request)).resolves.toEqual({
      balance: '100.000000000000',
    });

    expect(sessionsBetsRepository.handleRoundFinish).toHaveBeenCalledWith({
      ...request,
      session_payload: 'session-1',
    });
  });

  it('does not call wallet-related balance retrieval when blocked tenant sends a BET', async () => {
    const request = buildBetWinRequest();
    const session = buildSession();

    sessionsBetsRepository.findSessionById = jest
      .fn()
      .mockResolvedValue(session);
    playersService.getPlayerData = jest.fn().mockResolvedValue({
      verificationLevel: 'LEVEL_1',
    });
    gamesRepository.isGameExcludedByExternalId = jest
      .fn()
      .mockResolvedValue({ isExcluded: false });
    gameRestrictionsService.getTenantGlobalStatus = jest
      .fn()
      .mockResolvedValue({ allGamesBlocked: true });

    await expect(
      service.handleBetWin(request, '127.0.0.1', ClientType.desktop),
    ).rejects.toBeInstanceOf(ForbiddenException);

    expect(sessionsBetsRepository.getPlayerBalance).not.toHaveBeenCalled();
  });

  it('rejects BetWin with BET when the game becomes restricted for the active session device', async () => {
    const request = buildBetWinRequest();
    const session = buildSession();

    sessionsBetsRepository.findSessionById = jest
      .fn()
      .mockResolvedValue(session);
    playersService.getPlayerData = jest.fn().mockResolvedValue({
      verificationLevel: 'LEVEL_1',
    });
    gamesRepository.isGameExcludedByExternalId = jest
      .fn()
      .mockResolvedValue({ isExcluded: false });
    gameRestrictionsService.getTenantGlobalStatus = jest
      .fn()
      .mockResolvedValue({ allGamesBlocked: false });
    gameRestrictionsService.checkGameAccess = jest.fn().mockResolvedValue({
      allowed: false,
      reason: 'Game is blocked for this device',
    });

    await expect(
      service.handleBetWin(request, '127.0.0.1', ClientType.desktop),
    ).rejects.toMatchObject({
      response: {
        isRaw: true,
        body: {
          code: 'game_restricted',
          msg: 'Game is blocked for this device',
          meta: {
            api_code: '403',
          },
        },
      },
    });

    expect(sessionsBetsRepository.getPlayerBalance).not.toHaveBeenCalled();
    expect(sessionsBetsRepository.handleBet).not.toHaveBeenCalled();
  });

  it('rejects BetWin with BET when the player is LEVEL_0', async () => {
    const request = buildBetWinRequest();
    const session = buildSession();

    sessionsBetsRepository.findSessionById = jest
      .fn()
      .mockResolvedValue(session);
    gamesRepository.isGameExcludedByExternalId = jest
      .fn()
      .mockResolvedValue({ isExcluded: false });
    playersService.getPlayerData = jest.fn().mockResolvedValue({
      verificationLevel: 'LEVEL_0',
    });

    await expect(
      service.handleBetWin(request, '127.0.0.1', ClientType.desktop),
    ).rejects.toThrow('KYC Level 1 approval is required before betting');

    expect(
      gameRestrictionsService.getTenantGlobalStatus,
    ).not.toHaveBeenCalled();
    expect(sessionsBetsRepository.getPlayerBalance).not.toHaveBeenCalled();
    expect(sessionsBetsRepository.handleBet).not.toHaveBeenCalled();
  });

  it('rejects BetWin with BET when the player is responsible gaming restricted', async () => {
    const request = buildBetWinRequest();
    const session = buildSession();

    sessionsBetsRepository.findSessionById = jest
      .fn()
      .mockResolvedValue(session);
    gamesRepository.isGameExcludedByExternalId = jest
      .fn()
      .mockResolvedValue({ isExcluded: false });
    playersService.getPlayerData = jest.fn().mockResolvedValue({
      exclusion_end_date: '2026-05-01T00:00:00.000Z',
      status_type: 'TIMEOUT',
      verificationLevel: 'LEVEL_1',
    });

    await expect(
      service.handleBetWin(request, '127.0.0.1', ClientType.desktop),
    ).rejects.toMatchObject({
      response: {
        isRaw: true,
        body: {
          code: 'RESPONSIBLE_GAMING_RESTRICTED',
          message: 'Cuenta restringida por Autoexclusión o Periodo de Descanso',
          restrictionEndsAt: '2026-05-01T00:00:00.000Z',
          restrictionType: 'TIMEOUT',
        },
      },
    });

    expect(
      gameRestrictionsService.getTenantGlobalStatus,
    ).not.toHaveBeenCalled();
    expect(sessionsBetsRepository.getPlayerBalance).not.toHaveBeenCalled();
    expect(sessionsBetsRepository.handleBet).not.toHaveBeenCalled();
  });
});

function buildBetWinRequest(): BetWinRequest {
  return {
    currency: 'USD',
    game_id: 'game-ext-1',
    player_id: 'player-1',
    round_id: 'round-1',
    session_payload: 'session-1',
    transactions: [
      {
        amount: '10.000000000000',
        bet_type: SessionTransactionType.BET,
        id: 'bet-1',
        jackpot_details: {
          total_contribution: '0',
          total_win: '0',
        },
        type: SessionTransactionType.BET,
      },
    ],
  };
}

function buildSession(): PlayerGameSession {
  return {
    clientType: ClientType.mobile,
    createdAt: new Date('2026-03-12T10:00:00.000Z'),
    gameId: 'game-1',
    id: 'session-1',
    playerCountry: 'PY',
    playerId: 'player-1',
    playerIp: '127.0.0.1',
    restrictionDeviceType: 'mobile',
    tenantId: 'tenant-1',
    updatedAt: new Date('2026-03-12T10:00:00.000Z'),
  } as PlayerGameSession;
}

function buildGame(): Game {
  return {
    category: 'slots',
    createdAt: new Date('2026-03-12T10:00:00.000Z'),
    demo: true,
    devices: ['desktop', 'mobile'],
    externalId: 'game-ext-1',
    featureGroup: null,
    hasFreespins: false,
    id: 'game-1',
    licences: ['EE'],
    payout: null,
    producerId: 'producer-1',
    producerName: 'Provider',
    releasedAt: null,
    restrictions: null,
    status: 'ACTIVE',
    theme: null,
    title: 'Game',
    updatedAt: new Date('2026-03-12T10:00:00.000Z'),
    volatilityRating: null,
  } as unknown as Game;
}

function buildGameSessionTransaction(): GameSessionTransaction {
  return {
    balanceAfter: new Decimal('90.000000000000'),
    balanceBefore: new Decimal('100.000000000000'),
    betAmount: new Decimal('10.000000000000'),
    createdAt: new Date('2026-03-12T10:01:00.000Z'),
    currency: 'USD',
    externalId: 'bet-1',
    id: 'tx-1',
    playerCountry: 'PY',
    playerIp: '127.0.0.1',
    rollbackId: null,
    roundFinished: false,
    roundId: 'round-1',
    sessionId: 'session-1',
    status: 'OK',
    type: SessionTransactionType.BET,
    updatedAt: new Date('2026-03-12T10:01:00.000Z'),
    walletId: 'wallet-1',
    winAmount: new Decimal('0'),
  } as GameSessionTransaction;
}
