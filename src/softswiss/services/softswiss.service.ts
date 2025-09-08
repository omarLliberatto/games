import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { SignedHttpService } from './signed-http.service';
import { GetGamesRequestConfig } from '../dtos/games-list-request';
import { GameListResponse } from '../dtos/games-list.response';

import { PrismaService } from '@db/prisma/prisma.service';
import { ConfigType } from '@nestjs/config';
import { config } from 'src/config';
import { catchError } from 'rxjs';
import { Prisma } from '@prisma/client';
import { CreateSessionForUserParams } from '../dtos/sessions-bets/create-session-for-user';
import { SessionsBetsRepository } from '../repositories/sessions-bets.repository';
import { MockPlayersService } from '@common/mock/mock-players.service';

@Injectable()
export class SoftswissService {
  constructor(
    private prisma: PrismaService,
    private http: SignedHttpService,
    private playersService: MockPlayersService,
    private sessionsRepository: SessionsBetsRepository,
    @Inject(config.KEY) private env: ConfigType<typeof config>,
  ) {}

  async getLogs(query: { page?: number; count?: number; path?: string }) {
    const page = query.page && query.page > 0 ? query.page : 1;
    const count = query.count && query.count > 0 ? query.count : 10;
    const skip = (page - 1) * count;

    const where: Prisma.SoftswissLogWhereInput = {
      NOT: {
        url: '/api/v1/softswiss/logs',
      },
    };

    if (query.path) {
      where.url = {
        contains: query.path,
        mode: 'insensitive',
      };
    }

    const [items, total] = await this.prisma.$transaction([
      this.prisma.softswissLog.findMany({
        where,
        skip,
        take: count,
        orderBy: { date: 'desc' },
      }),
      this.prisma.softswissLog.count({ where }),
    ]);

    return {
      page,
      count,
      total,
      totalPages: Math.ceil(total / count),
      items,
    };
  }

  getProviders() {
    const payload = {
      casino_id: this.env.softswiss.CASINO_ID,
    };

    return this.http.post('/v2/casino_a8r.Game/Providers', payload);
  }

  getGamesList() {
    const payload: GetGamesRequestConfig = {
      casino_id: this.env.softswiss.CASINO_ID,
      filter: {
        include_recalled: true,
        licences: ['EE'],
        providers: ['bgmng', 'acceptance'],
      },
    };

    return this.http
      .post<GameListResponse>('/v2/casino_a8r.Game/List', payload)
      .pipe(
        catchError((error) => {
          console.error(error.response.data);
          throw error;
        }),
      );
  }

  getDemoLauncher(
    gameId: string,
    playerIP: string,
    clientType: 'desktop' | 'mobile',
  ) {
    const payload = {
      casino_id: this.env.softswiss.CASINO_ID,
      game: gameId,
      locale: 'es',
      ip: playerIP,
      client_type: clientType,
      urls: {
        return_url: 'https://games-staging.orbitalsolutions.dev/',
      },
      jurisdiction: 'EE',
    };

    return this.http.post('/v2/casino_a8r.Launcher/Demo', payload).pipe(
      catchError((error) => {
        console.error(error.response.data);
        throw error;
      }),
    );
  }

  async getRealLauncher(params: CreateSessionForUserParams) {
    const player = await this.prisma.player.findUnique({
      where: { id: params.playerId },
    });

    if (!player) throw new NotFoundException('Player not found');

    const session =
      await this.sessionsRepository.createSessionForPlayer(params);

    const payload = {
      ip: params.playerIp,
      game: params.gameId,
      client_type: params.clientType,
      jurisdiction: player.country,
      session_payload: session.id,

      player: {
        ...player,
        nickname: player.fullName.replace(' ', '-'),
        date_of_birth: player.createdAt.toISOString(),
        registered_at: player.createdAt.toISOString(),
      },
      locale: 'es',
      urls: {
        return_url: 'https://games-staging.orbitalsolutions.dev/',
        deposit_url: 'https://games-staging.orbitalsolutions.dev/',
      },
      casino_id: this.env.softswiss.CASINO_ID,
    };

    console.log(payload.player);

    return this.http.post('/v2/casino_a8r.Launcher/Real', payload).pipe(
      catchError((error) => {
        console.error(error.response.data);
        throw error;
      }),
    );
  }
}
