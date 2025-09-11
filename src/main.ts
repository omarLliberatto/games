import { HttpAdapterHost, NestFactory } from '@nestjs/core';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { ConfigService } from '@nestjs/config';
import { GlobalErrorHandler } from './submodules/error-handler/filters/global-error-handler';
import { Request, Response } from 'express';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  app.setGlobalPrefix('api/v1');

  app.useGlobalFilters(new GlobalErrorHandler(app.get(HttpAdapterHost)));
  app.enableCors({ origin: '*' });

  const config = new DocumentBuilder()
    .setTitle('Casino Games API')
    .setVersion('0.1')
    .addBearerAuth(
      { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
      'access-token',
    )
    .build();

  const document = SwaggerModule.createDocument(app, config);

  // Ahora configuramos la UI de Swagger para que USE el endpoint anterior.
  // La ruta de la UI es /api/docs.
  SwaggerModule.setup('api/docs', app, document);

  const configService = new ConfigService();
  const port = configService.get('HTTP_PORT') || 3000;
  await app.listen(port);

  console.log(`Server running on http://localhost:${port}/api/docs`);
}
bootstrap();
