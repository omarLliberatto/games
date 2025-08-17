import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
} from '@nestjs/common';
import { ConfigType } from '@nestjs/config';
import { createHmac } from 'crypto';
import { Observable } from 'rxjs';
import { config } from 'src/config';

@Injectable()
export class SoftswissGuard implements CanActivate {
  constructor(@Inject(config.KEY) private env: ConfigType<typeof config>) {}

  canActivate(
    context: ExecutionContext,
  ): boolean | Promise<boolean> | Observable<boolean> {
    const request = context.switchToHttp().getRequest();
    const body = request.body;
    const forbiddenResponse = {
      code: 'invalid_argument',
      meta: { api_code: 403 },
    };

    const expectedSignature = this.createSignature(body);
    const signature = request.headers['x-request-sign'];

    if (!signature) throw new ForbiddenException(forbiddenResponse);

    if (signature !== expectedSignature)
      throw new ForbiddenException(forbiddenResponse);

    return true;
  }

  createSignature(body: any) {
    body = body || {};
    body = typeof body === 'string' ? body : JSON.stringify(body);

    return createHmac('sha256', this.env.softswiss.AUTH_TOKEN)
      .update(body)
      .digest('hex');
  }
}
