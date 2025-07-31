import { Injectable } from '@nestjs/common';
import { SignedHttpService } from './signed-http.service';
import { GetGamesRequestConfig } from '../dtos/games-list-request';
import { ISO_1366_Countries as L } from '@common/enums/ISO-3166.enum';
import { GameListResponse } from '../dtos/games-list.response';

import { PrismaService } from '@db/prisma/prisma.service';

@Injectable()
export class SoftswissService {
  constructor(
    private http: SignedHttpService,
    private prisma: PrismaService,
  ) {}

  unhandledWebhook(
    body: any,
    method: string,
    url: string,
    query: any,
    headers: any,
  ) {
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

  getGamesList() {
    const payload: GetGamesRequestConfig = {
      casino_id: 'casino_id_example',
      filter: {
        fee_groups: ['provider1_feegroup1', 'provider3_feegroup2'],
        include_recalled: true,
        licences: [L.ALGERIA, L.BELARUS],
        producers: ['producer1', 'producer2', 'producer3'],
        providers: ['provider1', 'provider2'],
      },
    };

    return this.http.post<GameListResponse>(
      '/v2/casino_a8r.Game/List',
      payload,
    );
  }
}
