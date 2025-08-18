import { HttpAdapterHost, NestFactory } from '@nestjs/core';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { ConfigService } from '@nestjs/config';

import {
  FastifyAdapter,
  NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { GlobalErrorHandler } from './submodules/error-handler/filters/global-error-handler';
import { LoggerInterceptor } from './app.middleware';
import { PrismaService } from '@db/prisma/prisma.service';

async function bootstrap() {
  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule,
    new FastifyAdapter({
      // ! Security breach - Remove this for production
      trustProxy: true,
    }),
  );
  app.setGlobalPrefix('api/v1');

  // Development Logs
  const prisma = app.get(PrismaService);
  const fastifyInstance = app.getHttpAdapter().getInstance();
  fastifyInstance.addHook('preHandler', async (req: any, reply: any) => {
    try {
      const urlWithoutQuery = req.url.split('?')[0];

      await prisma.softswissLog.create({
        data: {
          url: urlWithoutQuery,
          method: req.method,
          requestBody: req.body ? { body: req.body } : {},
          queryParams: req.query ? { query: req.query } : {},
          requestHeaders: req.headers ? { headers: req.headers } : {},
        },
      });
    } catch (error) {
      console.error('Error saving request log in hook:', error);
    }
  });

  const httpAdapterHost = app.get(HttpAdapterHost);
  app.useGlobalFilters(new GlobalErrorHandler(httpAdapterHost));

  app.enableCors({
    origin: '*',
  });

  const config = new DocumentBuilder()
    .setTitle('Casino API')
    .setVersion('1.0')
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
      },
      'access-token',
    )
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
      },
      'refresh-token',
    )
    .build();
  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api/docs', app, document);

  await app.listen(new ConfigService().get('HTTP_PORT'));
  console.log(
    `Server is running on port http://localhost:${new ConfigService().get('HTTP_PORT')}/api/docs`,
  );
}
bootstrap();
