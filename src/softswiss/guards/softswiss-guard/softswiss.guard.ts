import {
  CanActivate,
  ExecutionContext,
  BadRequestException,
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
      msg: 'Forbidden',
      meta: {
        api_code: '403',
        api_message: 'Forbidden',
      },
    };

    console.log('\n');
    console.log('RAW BODY', body);
    const expectedSignature = this.createSignature(body);
    const signature = request.headers['x-request-sign'];

    if (!signature)
      throw new BadRequestException({
        isRaw: true,
        body: forbiddenResponse,
      });

    console.log('RECEIVED SIGNATURE', signature);

    if (signature !== expectedSignature)
      throw new BadRequestException({
        isRaw: true,
        body: forbiddenResponse,
      });

    return true;
  }

  createSignature(body: any) {
    body = body || 'null';
    body = typeof body === 'string' ? body : JSON.stringify(body);

    console.log('BODY', body);

    const keyFirst = createHmac('sha256', this.env.softswiss.AUTH_TOKEN)
      .update(body)
      .digest('hex');
    const bodyFirst = createHmac('sha256', body)
      .update(this.env.softswiss.AUTH_TOKEN)
      .digest('hex');

    console.log('KEY FIRST', keyFirst);
    console.log('BODY FIRST', bodyFirst);

    return keyFirst;
  }
}
