import { Inject, Injectable } from '@nestjs/common';
import { ConfigType } from '@nestjs/config';
import { catchError, lastValueFrom, map } from 'rxjs';
import { config } from 'src/config';

import { MockPlayersService } from '@common/mock/mock-players.service';
import { SoftSwissHttpService } from '@common/services/softswiss-http.service';

import { GamesRepository } from './games.repository';
import { CreateSessionForUserParams } from './types/create-session-for-user';

@Injectable()
export class GamesService {
  constructor(
    private http: SoftSwissHttpService,
    private playersService: MockPlayersService,
    private gamesRepository: GamesRepository,
    @Inject(config.KEY) private env: ConfigType<typeof config>,
  ) {}

  findAll() {
    return this.gamesRepository.findAll();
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
    const player = await this.playersService.getById(params.playerId);
    const session = await this.gamesRepository.createSessionForPlayer({
      ...params,
      playerId: player.id,
    });

    const payload = {
      ip: params.playerIp,
      game: session.game.externalId,
      client_type: params.clientType,
      jurisdiction: player.country,
      session_payload: session.id,

      player,
      locale: 'es',
      urls: {
        return_url: 'https://games-staging.orbitalsolutions.dev/',
        deposit_url: 'https://games-staging.orbitalsolutions.dev/',
      },
      casino_id: this.env.softswiss.CASINO_ID,
    };

    return lastValueFrom(
      this.http.post('/v2/casino_a8r.Launcher/Real', payload).pipe(
        catchError((error) => {
          console.error(error.response.data);
          throw error;
        }),
        map((response) => response.data),
      ),
    );
  }
}
