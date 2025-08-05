import { Inject, Injectable } from '@nestjs/common';
import { SignedHttpService } from './signed-http.service';
import { GetGamesRequestConfig } from '../dtos/games-list-request';
import { GameListResponse } from '../dtos/games-list.response';

import { PrismaService } from '@db/prisma/prisma.service';
import { ConfigType } from '@nestjs/config';
import { config } from 'src/config';
import { catchError } from 'rxjs';

@Injectable()
export class SoftswissService {
  constructor(
    private http: SignedHttpService,
    private prisma: PrismaService,
    @Inject(config.KEY) private env: ConfigType<typeof config>,
  ) {}

  unhandledWebhook(
    body: any,
    method: string,
    url: string,
    query: any,
    headers: any,
  ) {
    const data = {
      url,
      method,
      requestBody: { body },
      queryParams: { query },
      requestHeaders: { headers },
    };

    console.log(data);

    return this.prisma.softswissLog.create({
      data: {
        url,
        method,
        requestBody: { body },
        queryParams: { query },
        requestHeaders: { headers },
      },
    });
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
}
