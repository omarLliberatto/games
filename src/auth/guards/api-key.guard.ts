import {
  Injectable,
  ExecutionContext,
  UnauthorizedException,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { Request } from 'express';
import { IS_PUBLIC_KEY } from 'src/auth/decorators/public-api.decorator';

@Injectable()
export class ApiKeyGuard {
  private readonly logger = new Logger(ApiKeyGuard.name);
  private readonly internalApiSecret: string;

  constructor(
    private reflector: Reflector,
    private readonly configService: ConfigService,
  ) {
    this.internalApiSecret = this.configService.get<string>(
      'INTERNAL_API_SECRET',
    );
    if (!this.internalApiSecret) {
      this.logger.error(
        'INTERNAL_API_SECRET no está definida en las variables de entorno.',
      );
      throw new Error('Error de configuración del servidor.');
    }
  }

  canActivate(context: ExecutionContext): boolean {
    return true;
    const isPublic = this.reflector.get(IS_PUBLIC_KEY, context.getHandler());
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<Request>();
    let providedKey = request.headers['x-internal-api-key'];


    if (!providedKey) {
      providedKey = request.headers['x-api-key'];

      if (!providedKey)
        throw new UnauthorizedException('Falta la clave API interna.');
    }

    if (providedKey !== this.internalApiSecret) {
      throw new UnauthorizedException('Clave API interna no válida.');
    }

    return true;
  }
}
