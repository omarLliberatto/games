// 1. FORZAR UTC PARA GLI 2.2.1
process.env.TZ = 'UTC';

import { NestFactory } from '@nestjs/core';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { ConfigService } from '@nestjs/config';
import { GlobalErrorHandler } from './submodules/error-handler/filters/global-error-handler';
import { Logger, ValidationPipe } from '@nestjs/common';

import { Request, Response, json } from 'express';
import { PlayerBlockedGuard } from './common/guards/player-blocked.guard';

declare global {
  namespace Express {
    interface Request {
      rawBody?: string;
      user?: {
        id: string;
        username: string;
        fullName: string;
        role: any;
        tenantId?: string;
        [key: string]: any;
      };
      player?: {
        id: string;
        username: string;
        tenant_id: string;
        first_name: string;
        last_name: string;
        nickname: string;
        email: string;
        tenantId?: string;
        firstName?: string;
        lastName?: string;
        [key: string]: any;
      };
      authPermissions?: string[];
    }
  }
}

const getRawBody = (
  req: Request,
  res: Response,
  buf: Buffer,
  encoding: string,
) => {
  if (buf && buf.length) {
    req.rawBody = buf.toString((encoding as BufferEncoding) || 'utf8');
  }
};

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const logger = new Logger('Bootstrap');

  app.getHttpAdapter().getInstance().set('trust proxy', true);
  app.use(json({ verify: getRawBody }));

  app.setGlobalPrefix('api/v1');

  app.useGlobalFilters(app.get(GlobalErrorHandler));
  app.useGlobalPipes(
    new ValidationPipe({
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.useGlobalGuards(app.get(PlayerBlockedGuard));
  app.enableCors({
    origin: '*',
    allowedHeaders: [
      'Accept',
      'Authorization',
      'Content-Type',
      'x-api-key',
      'x-authorizer',
      'x-country',
      'x-internal-api-key',
      'x-internal-secret',
      'x-player-data',
      'x-player-id',
      'x-region',
      'x-tenant-id',
      'x-user-data',
      'x-user-permissions',
    ],
  });

  const config = new DocumentBuilder()
    .setTitle('Casino Games API')
    .setVersion('0.1')
    .addApiKey(
      {
        type: 'apiKey',
        name: 'x-api-key',
        in: 'header',
      },
      'x-api-key',
    )
    .addApiKey(
      {
        type: 'apiKey',
        name: 'x-internal-secret',
        in: 'header',
      },
      'x-internal-secret',
    )
    .addApiKey(
      {
        type: 'apiKey',
        name: 'x-authorizer',
        in: 'header',
      },
      'x-authorizer',
    )
    .addApiKey(
      {
        type: 'apiKey',
        name: 'x-tenant-id',
        in: 'header',
      },
      'x-tenant-id',
    )
    .build();

  const document = SwaggerModule.createDocument(app, config);

  SwaggerModule.setup('api/docs', app, document, {
    swaggerOptions: { defaultModelsExpandDepth: -1 },
  });

  const configService = new ConfigService();
  const port = configService.get('HTTP_PORT') || 3000;
  await app.listen(port);

  console.log(`Server running on http://localhost:${port}/api/docs`);

  // Log de evidencia para el auditor:
  const now = new Date();
  logger.log(
    `[GLI-CLOCK] Sistema iniciado. Hora del Servidor: ${now.toISOString()} (Debe coincidir con UTC)`,
  );
}
bootstrap();
