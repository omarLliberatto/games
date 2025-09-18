import { HttpAdapterHost, NestFactory, Reflector } from '@nestjs/core';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { ConfigService } from '@nestjs/config';
import { GlobalErrorHandler } from './submodules/error-handler/filters/global-error-handler';
import { ValidationPipe } from '@nestjs/common';
import { ApiKeyGuard } from './auth/guards/api-key.guard';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.getHttpAdapter().getInstance().set('trust proxy', true);

  app.setGlobalPrefix('api/v1');

  app.useGlobalFilters(new GlobalErrorHandler(app.get(HttpAdapterHost)));
  app.useGlobalGuards(new ApiKeyGuard(new Reflector()));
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
