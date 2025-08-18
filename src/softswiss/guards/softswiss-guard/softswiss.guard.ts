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
      msg: 'Forbidden',
      meta: {
        api_code: '403',
        api_message: 'Forbidden',
      },
    };

    const expectedSignature = this.createSignature(body);
    const signature = request.headers['x-request-sign'];

    if (!signature)
      throw new BadRequestException({
        isRaw: true,
        body: forbiddenResponse,
      });

    // console.log('RECEIVED SIGN', signature);
    // console.log('EXPECTED SIGN', expectedSignature);

    if (signature !== expectedSignature) {
      // Logger.error('SIGNATURE DOES NOT MATCH');
      return true;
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
