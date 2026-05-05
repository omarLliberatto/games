import {
  CanActivate,
  ExecutionContext,
  BadRequestException,
  Inject,
  Injectable,
  Logger,
} from '@nestjs/common';
import { ConfigType } from '@nestjs/config';
import { createHmac } from 'crypto';
import { Observable } from 'rxjs';
import { config } from 'src/config';

import { getRequestContext } from './utils/webhook-debug-log.util';

@Injectable()
export class SoftswissGuard implements CanActivate {
  private readonly logger = new Logger(SoftswissGuard.name);

  constructor(@Inject(config.KEY) private env: ConfigType<typeof config>) {}

  canActivate(
    context: ExecutionContext,
  ): boolean | Promise<boolean> | Observable<boolean> {
    const request = context.switchToHttp().getRequest();
    const body = request.rawBody;
    const forbiddenResponse = {
      code: 'invalid_argument',
      msg: 'Forbidden',
      meta: {
        api_code: '403',
        api_message: 'Forbidden',
      },
    };

    const expectedSignature = this.createSignature(body);
    const signature = request.headers['x-request-sign'];

    if (!signature) {
      this.logger.warn(
        `[SOFTSWISS WEBHOOK] signature missing ${JSON.stringify(
          getRequestContext(request),
        )}`,
      );
      throw new BadRequestException({
        isRaw: true,
        body: forbiddenResponse,
      });
    }

    if (signature !== expectedSignature) {
      this.logger.error(
        `[SOFTSWISS WEBHOOK] signature mismatch ${JSON.stringify(
          getRequestContext(request),
        )}`,
      );
      throw new BadRequestException({
        isRaw: true,
        body: forbiddenResponse,
      });
    }

    return true;
  }

  createSignature(body: any) {
    body = body || 'null';
    body = typeof body === 'string' ? body : JSON.stringify(body);

    const keyFirst = createHmac('sha256', this.env.softswiss.AUTH_TOKEN)
      .update(body)
      .digest('hex');

    return keyFirst;
  }
}
