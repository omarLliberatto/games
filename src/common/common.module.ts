import { Global, Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';

import { SoftSwissHttpService } from './services/softswiss-http.service';
import { CoreHttpService } from './services/core-http.service';
import { GameRestrictionsService } from './services/game-restrictions.service';
import { WalletsInternalService } from './services/wallets-internal.service';
import { PlayersService } from './services/players.service';
import { TenantTimezoneService } from './services/tenant-timezone.service';
import { PlayerBlockedGuard } from './guards/player-blocked.guard';

@Global()
@Module({
  imports: [HttpModule],
  exports: [
    PlayersService,
    SoftSwissHttpService,
    CoreHttpService,
    GameRestrictionsService,
    WalletsInternalService,
    TenantTimezoneService,
    PlayerBlockedGuard,
  ],
  providers: [
    PlayersService,
    SoftSwissHttpService,
    CoreHttpService,
    GameRestrictionsService,
    WalletsInternalService,
    TenantTimezoneService,
    PlayerBlockedGuard,
  ],
})
export class CommonModule {}
