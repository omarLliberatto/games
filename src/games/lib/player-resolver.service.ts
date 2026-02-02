import { Inject, Injectable } from '@nestjs/common';
import { ConfigType } from '@nestjs/config';
import { config } from 'src/config';
import { HttpService } from '@nestjs/axios';
import { catchError, Observable } from 'rxjs';
import { AxiosResponse } from 'axios';

export interface RestrictedGame {
  id: string;
  playerId: string;
  gameId: string;
  tenantId: string;
  reason: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  game: {
    id: string;
    title: string;
    producer: {
      name: string;
    };
  };
}

export interface RestrictedProducer {
  id: string;
  playerId: string;
  producerId: string;
  tenantId: string;
  reason: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  producer: {
    id: string;
    name: string;
  };
}

@Injectable()
export class PlayerResolverService {
  constructor(
    private http: HttpService,
    @Inject(config.KEY) private env: ConfigType<typeof config>,
  ) {}

  getRestrictedGames(
    playerId: string,
    tenantId: string,
  ): Observable<AxiosResponse<RestrictedGame[]>> {
    return this.http
      .get<RestrictedGame[]>(
        `${this.env.players.SERVICE_URL}/players/${playerId}/restrictions/games`,
        {
          headers: {
            'x-tenant-id': tenantId,
          },
        },
      )
  }

  getRestrictedProducers(
    playerId: string,
    tenantId: string,
  ): Observable<AxiosResponse<RestrictedProducer[]>> {
    return this.http.get<RestrictedProducer[]>(
      `${this.env.players.SERVICE_URL}/players/${playerId}/restrictions/producers`,
      {
        headers: {
          'x-tenant-id': tenantId,
        },
      },
    );
  }
}
