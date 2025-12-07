import { Global, Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';

import { MockPlayersService } from './mock/mock-players.service';
import { SoftSwissHttpService } from './services/softswiss-http.service';
import { CoreHttpService } from './services/core-http.service';
import { GameRestrictionsService } from './services/game-restrictions.service';
import { WalletsInternalService } from './services/wallets-internal.service';

@Global()
@Module({
  imports: [HttpModule],
  exports: [
    MockPlayersService,
    SoftSwissHttpService,
    CoreHttpService,
    GameRestrictionsService,
    WalletsInternalService,
  ],
  providers: [
    MockPlayersService,
    SoftSwissHttpService,
    CoreHttpService,
    GameRestrictionsService,
    WalletsInternalService,
  ],
})
export class CommonModule {}
