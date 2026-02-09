// 1. FORZAR UTC PARA GLI 2.2.1
process.env.TZ = 'UTC';

import { HttpAdapterHost, NestFactory, Reflector } from '@nestjs/core';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { ConfigService } from '@nestjs/config';
import { GlobalErrorHandler } from './submodules/error-handler/filters/global-error-handler';
import { Logger, ValidationPipe } from '@nestjs/common';

import { Request, Response, json } from 'express';
import { PlayerBlockedGuard } from './common/guards/player-blocked.guard';
import { PlayersService } from './common/services/players.service';

declare global {
  namespace Express {
    interface Request {
      rawBody?: string;
      user?: {
        id: string;
        username: string;
        fullName: string;
        role: string;
        tenantId?: string;
        [key: string]: any;
      };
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

  app.useGlobalFilters(new GlobalErrorHandler(app.get(HttpAdapterHost)));
  app.useGlobalPipes(
    new ValidationPipe({
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.useGlobalGuards(
    new PlayerBlockedGuard(app.get(Reflector), app.get(PlayersService)),
  );
  app.enableCors({ origin: '*' });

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
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        name: 'Authoriation',
        in: 'header',
      },
      'access-token',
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
