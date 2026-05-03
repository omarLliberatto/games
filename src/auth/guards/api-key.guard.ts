import {
  CanActivate,
  Injectable,
  ExecutionContext,
  UnauthorizedException,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Request } from 'express';

@Injectable()
export class ApiKeyGuard implements CanActivate {
  private readonly logger = new Logger(ApiKeyGuard.name);
  private readonly internalApiSecret: string;

  constructor(private readonly configService: ConfigService) {
    const internalApiSecret = this.configService.get<string>(
      'INTERNAL_API_SECRET',
    );
    if (!internalApiSecret) {
      this.logger.error(
        'INTERNAL_API_SECRET no está definida en las variables de entorno.',
      );
      throw new Error('Error de configuración del servidor.');
    }

    this.internalApiSecret = internalApiSecret;
  }

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    const providedKey =
      this.getHeader(request, 'x-internal-secret') ??
      this.getHeader(request, 'x-internal-api-key') ??
      this.getHeader(request, 'x-api-key');

    if (!providedKey) {
      throw new UnauthorizedException('Falta la clave API interna.');
    }

    if (providedKey !== this.internalApiSecret) {
      throw new UnauthorizedException('Clave API interna no válida.');
    }

    return true;
  }

  private getHeader(request: Request, key: string): string | undefined {
    const value = request.headers[key];

    if (Array.isArray(value)) {
      return value[0];
    }

    return value;
  }
}
