import { Inject, Injectable } from '@nestjs/common';
import { ConfigType } from '@nestjs/config';
import { config } from 'src/config';

import { ALL_LICENCES } from '../data/softswiss-licences';
import { SoftSwissHttpService } from '@common/services/softswiss-http.service';
import { lastValueFrom, map, Observable } from 'rxjs';
import { GameListResponse } from '../types/softswiss-game';

@Injectable()
export class SoftswissService {
  constructor(
    @Inject(config.KEY) private env: ConfigType<typeof config>,
    private http: SoftSwissHttpService,
  ) {}

  getProviders(): Promise<string[]> {
    return lastValueFrom(
      this.http
        .post<{ providers: string[] }>('/v2/casino_a8r.Game/Providers', {
          casino_id: this.env.softswiss.CASINO_ID,
        })
        .pipe(
          map((response) => response.data),
          map((data) => data.providers),
        ),
    );
  }

  async getAllGames() {
    const providers = await this.getProviders();

    return lastValueFrom(
      this.http
        .post<GameListResponse>('/v2/casino_a8r.Game/List', {
          casino_id: this.env.softswiss.CASINO_ID,
          filter: {
            include_recalled: true,
            licences: ALL_LICENCES,
            providers: providers,
          },
        })
        .pipe(
          map((response) => response.data),
          map((response) => response.providers),
        ),
    );
  }
}
