import { Global, Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';

import { SoftSwissHttpService } from './services/softswiss-http.service';
import { CoreHttpService } from './services/core-http.service';
import { GameRestrictionsService } from './services/game-restrictions.service';
import { WalletsInternalService } from './services/wallets-internal.service';
import { PlayersService } from './services/players.service';
import { PlayerBlockedGuard } from './guards/player-blocked.guard';
import { TenantConfigService } from './services/tenant-config.service';

@Global()
@Module({
  imports: [HttpModule],
  exports: [
    PlayersService,
    SoftSwissHttpService,
    CoreHttpService,
    GameRestrictionsService,
    WalletsInternalService,
    TenantConfigService,
    PlayerBlockedGuard,
  ],
  providers: [
    PlayersService,
    SoftSwissHttpService,
    CoreHttpService,
    GameRestrictionsService,
    WalletsInternalService,
    TenantConfigService,
    PlayerBlockedGuard,
  ],
})
export class CommonModule {}
