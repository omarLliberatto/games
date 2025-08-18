import { Inject, Injectable } from '@nestjs/common';
import { SignedHttpService } from './signed-http.service';
import { GetGamesRequestConfig } from '../dtos/games-list-request';
import { GameListResponse } from '../dtos/games-list.response';

import { PrismaService } from '@db/prisma/prisma.service';
import { ConfigType } from '@nestjs/config';
import { config } from 'src/config';
import { catchError } from 'rxjs';
import { Prisma } from '@prisma/client';

const mockPlayer = {
  id: '458f80a6-c9e8-46b6-802f-83d284b23051',
  email: 'matias@vextar.lat',
  firstname: 'Matias',
  lastname: 'Vextar',
  nickname: 'Matias-Vextar',
  date_of_birth: '2003-12-31T15:30:00Z',
  registered_at: '2024-12-31T15:30:00Z',
  country: 'EE',
  tags: [],
  currency: 'USD',
};

const sessionId = '7458f80a6-c9e8-46c6-802f-83d284b23012';

@Injectable()
export class SoftswissService {
  constructor(
    private http: SignedHttpService,
    @Inject(config.KEY) private env: ConfigType<typeof config>,
    private prisma: PrismaService,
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
        contains: query.path, // busca substring
        mode: 'insensitive', // case insensitive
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

  getRealLauncher(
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
        deposit_url: 'https://games-staging.orbitalsolutions.dev/',
      },
      player: mockPlayer,
      jurisdiction: 'EE',
      session_payload: sessionId,
    };

    return this.http.post('/v2/casino_a8r.Launcher/Real', payload).pipe(
      catchError((error) => {
        console.error(error.response.data);
        throw error;
      }),
    );
  }
}
