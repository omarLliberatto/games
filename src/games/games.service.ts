import { Inject, Injectable } from '@nestjs/common';
import { ConfigType } from '@nestjs/config';
import { catchError } from 'rxjs';
import { config } from 'src/config';

import { MockPlayersService } from '@common/mock/mock-players.service';
import { SoftSwissHttpService } from '@common/services/softswiss-http.service';
import { CreateSessionForUserParams } from './dtos/create-session-for-user';

@Injectable()
export class GamesService {
  constructor(
    private http: SoftSwissHttpService,
    private playersService: MockPlayersService,
    @Inject(config.KEY) private env: ConfigType<typeof config>,
  ) {}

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
    return player;

    // const session =
    //   await this.sessionsRepository.createSessionForPlayer(params);

    // const payload = {
    //   ip: params.playerIp,
    //   game: params.gameId,
    //   client_type: params.clientType,
    //   jurisdiction: player.country,
    //   session_payload: session.id,

    //   player: {
    //     ...player,
    //     nickname: player.fullName.replace(' ', '-'),
    //     date_of_birth: player.createdAt.toISOString(),
    //     registered_at: player.createdAt.toISOString(),
    //   },
    //   locale: 'es',
    //   urls: {
    //     return_url: 'https://games-staging.orbitalsolutions.dev/',
    //     deposit_url: 'https://games-staging.orbitalsolutions.dev/',
    //   },
    //   casino_id: this.env.softswiss.CASINO_ID,
    // };

    // console.log(payload.player);

    // return this.http.post('/v2/casino_a8r.Launcher/Real', payload).pipe(
    //   catchError((error) => {
    //     console.error(error.response.data);
    //     throw error;
    //   }),
    // );
  }
}
