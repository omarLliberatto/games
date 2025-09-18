import {
  Injectable,
  ExecutionContext,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { IS_PUBLIC_KEY } from 'src/auth/decorators/public-api.decorator';

const API_KEY = '0a0H2YnIb1B4HK4JjObLp0EKI9fXXh7Y';

@Injectable()
export class ApiKeyGuard {
  constructor(private reflector: Reflector) {}

  canActivate(context: ExecutionContext) {
    const isPublic = this.reflector.get(IS_PUBLIC_KEY, context.getHandler());
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest();
    const apiKey = request.headers['x-api-key'];

    if (apiKey === API_KEY) return true;

    throw new UnauthorizedException('Invalid Credentials');
  }
}
