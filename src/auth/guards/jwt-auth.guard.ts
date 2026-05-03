import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import {
  getRequestAuthorizer,
  hydrateRequestIdentity,
  IS_PUBLIC_KEY,
} from 'src/submodules/sm-play-common';

@Injectable()
export class JwtGuard implements CanActivate {
  constructor(private reflector: Reflector) {
  }

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isPublic) return true;

    const request = context.switchToHttp().getRequest();
    hydrateRequestIdentity(request);

    if (getRequestAuthorizer(request) !== 'USERS') {
      throw new ForbiddenException('Wrong Access Point');
    }

    return true;
  }
}
