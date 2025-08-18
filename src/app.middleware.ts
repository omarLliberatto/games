import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
  Logger,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { PrismaService } from '@db/prisma/prisma.service';

@Injectable()
export class LoggerInterceptor implements NestInterceptor {
  constructor(private readonly prisma: PrismaService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const request = context.switchToHttp().getRequest();
    const urlWithoutQuery = request.originalUrl.split('?')[0];

    const logData = {
      url: urlWithoutQuery,
      method: request.method,
      requestBody: request.body ? request.body : {},
      queryParams: request.query ? { query: request.query } : {},
      requestHeaders: request.headers ? { headers: request.headers } : {},
    };

    return next.handle().pipe(
      tap(async () => {
        console.log('INTERCEPTOR', logData);
        try {
          await this.prisma.softswissLog.create({
            data: logData,
          });
        } catch (error) {
          Logger.error('Error saving request log:', error);
        }
      }),
    );
  }
}
