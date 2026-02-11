import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import * as jwt from 'jsonwebtoken';

import { PlayersService } from '../services/players.service';
import { IS_PUBLIC_KEY } from '../../submodules/sm-play-common/decorators/public.decorator';

export const SKIP_PLAYER_BLOCKED_GUARD_KEY = 'skipPlayerBlockedGuard';
export const REQUIRE_PLAYER_BLOCKED_CHECK_KEY = 'requirePlayerBlockedCheck';
export const PLAYER_ID_SOURCE_KEY = 'playerIdSource';

export type PlayerIdSource = 'header' | 'body';

@Injectable()
export class PlayerBlockedGuard implements CanActivate {
  private readonly logger = new Logger(PlayerBlockedGuard.name);

  constructor(
    private reflector: Reflector,
    private playersService: PlayersService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    this.logger.log('[BLOCKED GUARD] ENTER GUARD');

    const skipGuard = this.reflector.getAllAndOverride<boolean>(
      SKIP_PLAYER_BLOCKED_GUARD_KEY,
      [context.getHandler(), context.getClass()],
    );

    const requireCheck = this.reflector.getAllAndOverride<boolean>(
      REQUIRE_PLAYER_BLOCKED_CHECK_KEY,
      [context.getHandler(), context.getClass()],
    );

    const playerIdSource =
      this.reflector.getAllAndOverride<PlayerIdSource>(PLAYER_ID_SOURCE_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) ?? 'header';

    if (skipGuard && !requireCheck) {
      return true;
    }

    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    const request = context.switchToHttp().getRequest();
    let playerId: string | undefined;

    if (playerIdSource === 'body') {
      playerId = request.body?.player_id;
    } else {
      playerId = request.headers['x-player-id'];
    }

    // If playerId not found in header/body, try to extract from JWT token
    if (!playerId) {
      const authHeader = request.headers.authorization;
      if (authHeader?.startsWith('Bearer ')) {
        try {
          const token = authHeader.replace('Bearer ', '');
          const payload = jwt.decode(token) as { sub: string };
          playerId = payload?.sub;
        } catch {
          // If token decoding fails, continue without playerId
        }
      }
    }

    if (isPublic && !playerId) {
      return true;
    }

    if (!playerId) {
      const sourceMessage =
        playerIdSource === 'body'
          ? 'player_id is required in request body'
          : 'x-player-id header or valid JWT token is required';
      throw new ForbiddenException(sourceMessage);
    }

    this.logger.log(`[BLOCKED GUARD] CHECKING PLAYER ID ${playerId}`);

    try {
      const playerData = await this.playersService.getPlayerData(playerId);

      this.logger.log(
        `[BLOCKED GUARD] PlayerData: ${JSON.stringify(playerData)}`,
      );

      if (
        playerData.status === 'BLOCKED' ||
        playerData.status === 'SUSPENDED' ||
        playerData.status === 'CLOSED' ||
        playerData.status === 'INACTIVE' ||
        playerData.status === 'BANNED'
      ) {
        throw new ForbiddenException(`Player is ${playerData.status}`);
      }

      return true;
    } catch (error) {
      if (error instanceof ForbiddenException) {
        throw error;
      }

      this.logger.error(
        `Error checking player blocked status: ${error.message}`,
      );
      throw new ForbiddenException('Unable to verify player status');
    }
  }
}
