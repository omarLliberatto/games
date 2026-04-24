import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import * as jwt from 'jsonwebtoken';

import {
  buildResponsibleGamingRestrictedException,
  getResponsibleGamingRestriction,
} from '@common/utils/responsible-gaming-restriction';

import { PlayersService } from '../services/players.service';
import { IS_PUBLIC_KEY } from '../../submodules/sm-play-common/decorators/public.decorator';

export const SKIP_PLAYER_BLOCKED_GUARD_KEY = 'skipPlayerBlockedGuard';
export const REQUIRE_PLAYER_BLOCKED_CHECK_KEY = 'requirePlayerBlockedCheck';
export const PLAYER_ID_SOURCE_KEY = 'playerIdSource';
export const REQUIRE_KYC_LEVEL_ONE_CHECK_KEY = 'requireKycLevelOneCheck';

export type PlayerIdSource = 'header' | 'body';

@Injectable()
export class PlayerBlockedGuard implements CanActivate {
  private readonly logger = new Logger(PlayerBlockedGuard.name);

  constructor(
    private reflector: Reflector,
    private playersService: PlayersService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const skipGuard = this.reflector.getAllAndOverride<boolean>(
      SKIP_PLAYER_BLOCKED_GUARD_KEY,
      [context.getHandler(), context.getClass()],
    );

    const requireCheck = this.reflector.getAllAndOverride<boolean>(
      REQUIRE_PLAYER_BLOCKED_CHECK_KEY,
      [context.getHandler(), context.getClass()],
    );
    const requireKycLevelOneCheck = this.reflector.getAllAndOverride<boolean>(
      REQUIRE_KYC_LEVEL_ONE_CHECK_KEY,
      [context.getHandler(), context.getClass()],
    );

    const playerIdSource =
      this.reflector.getAllAndOverride<PlayerIdSource>(PLAYER_ID_SOURCE_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) ?? 'header';

    if (skipGuard && !requireCheck && !requireKycLevelOneCheck) {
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

    try {
      const playerData = await this.playersService.getPlayerData(playerId);
      const effectiveResponsibleGamingStatus =
        await this.playersService.getResponsibleGamingEffectiveStatus(playerId);
      const responsibleGamingRestriction = getResponsibleGamingRestriction(
        effectiveResponsibleGamingStatus,
      );

      if (responsibleGamingRestriction) {
        throw buildResponsibleGamingRestrictedException(
          responsibleGamingRestriction,
        );
      }

      if (
        playerData.status === 'BLOCKED' ||
        playerData.status === 'SUSPENDED' ||
        playerData.status === 'CLOSED' ||
        playerData.status === 'INACTIVE' ||
        playerData.status === 'BANNED'
      ) {
        throw new ForbiddenException(`Player is ${playerData.status}`);
      }

      if (requireKycLevelOneCheck) {
        this.playersService.assertKycLevelOneApproved(
          playerData.verificationLevel,
        );
      }

      return true;
    } catch (error) {
      if (error instanceof ForbiddenException) {
        throw error;
      }

      if (error instanceof NotFoundException) {
        if (isPublic) {
          return true;
        }
        throw new ForbiddenException('Player not found');
      }

      this.logger.error(
        `Error checking player blocked status: ${error.message}`,
      );
      throw new ForbiddenException('Unable to verify player status');
    }
  }
}
