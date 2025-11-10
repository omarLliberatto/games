import { HttpAdapterHost, NestFactory, Reflector } from '@nestjs/core';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { ConfigService } from '@nestjs/config';
import { GlobalErrorHandler } from './submodules/error-handler/filters/global-error-handler';
import { ValidationPipe } from '@nestjs/common';

import { Request, Response, json } from 'express';

declare global {
  namespace Express {
    interface Request {
      rawBody?: string
    }
  }
}

const getRawBody = (req: Request, res: Response, buf: Buffer, encoding: string) => {
  if (buf && buf.length) {
    req.rawBody = buf.toString((encoding as BufferEncoding) || 'utf8')
  }
}

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.getHttpAdapter().getInstance().set('trust proxy', true);
  app.use(json({ verify: getRawBody }))

  app.setGlobalPrefix('api/v1');

  app.useGlobalFilters(new GlobalErrorHandler(app.get(HttpAdapterHost)));
  app.useGlobalPipes(
    new ValidationPipe({
      forbidNonWhitelisted: true,
      transform: true,
    }),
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
    .addBearerAuth({
      type: 'http',
      scheme: 'bearer',
      name: 'Authoriation',
      in: 'header',
    }, 'access-token')
    .build();

  const document = SwaggerModule.createDocument(app, config);

  SwaggerModule.setup('api/docs', app, document, {
    swaggerOptions: { defaultModelsExpandDepth: -1 },
  });

  const configService = new ConfigService();
  const port = configService.get('HTTP_PORT') || 3000;
  await app.listen(port);

  console.log(`Server running on http://localhost:${port}/api/docs`);
}
bootstrap();
