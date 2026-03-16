import { SetMetadata, applyDecorators } from '@nestjs/common';
import {
  SKIP_PLAYER_BLOCKED_GUARD_KEY,
  REQUIRE_PLAYER_BLOCKED_CHECK_KEY,
  PLAYER_ID_SOURCE_KEY,
  REQUIRE_KYC_LEVEL_ONE_CHECK_KEY,
  PlayerIdSource,
} from '../guards/player-blocked.guard';

export const SkipPlayerBlockedGuard = () =>
  SetMetadata(SKIP_PLAYER_BLOCKED_GUARD_KEY, true);

export const RequirePlayerBlockedCheck = (source: PlayerIdSource = 'header') =>
  applyDecorators(
    SetMetadata(REQUIRE_PLAYER_BLOCKED_CHECK_KEY, true),
    SetMetadata(PLAYER_ID_SOURCE_KEY, source),
  );

export const RequireKycLevelOneCheck = () =>
  SetMetadata(REQUIRE_KYC_LEVEL_ONE_CHECK_KEY, true);
