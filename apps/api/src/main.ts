import 'reflect-metadata';

import { ValidationPipe, type INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Logger as PinoLogger } from 'nestjs-pino';

import { AppModule } from './app.module';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';

function configureSwagger(app: INestApplication): void {
  const config = new DocumentBuilder()
    .setTitle('Relay API')
    .setDescription(
      'Order coordination service for a multi-vendor marketplace. ' +
        'Receives orders, splits them into vendor-scoped fulfillments, ' +
        'and emits an event stream + immutable audit log for each transition.',
    )
    .setVersion('0.1.0')
    .addTag('orders', 'Customer orders + lifecycle')
    .addTag('vendors', 'Marketplace vendors')
    .addTag('fulfillments', 'Vendor-scoped fulfillment requests')
    .addTag('events', 'Persisted event log per order')
    .addTag('audit', 'Immutable audit trail')
    .addTag('health', 'Liveness + dependency checks')
    .build();

  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('docs', app, document, {
    swaggerOptions: { persistAuthorization: true },
  });
}

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  app.useLogger(app.get(PinoLogger));

  const corsOrigins = (process.env.CORS_ORIGINS ?? 'http://localhost:3000')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  app.enableCors({ origin: corsOrigins, credentials: true });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: false },
    }),
  );
  app.useGlobalFilters(new AllExceptionsFilter(app.get(PinoLogger)));

  configureSwagger(app);

  const port = Number(process.env.PORT ?? 4000);
  await app.listen(port);

  const logger = app.get(PinoLogger);
  logger.log(`Relay API listening on http://localhost:${port}`);
  logger.log(`Swagger docs at http://localhost:${port}/docs`);
}

bootstrap().catch((err) => {
  // eslint-disable-next-line no-console
  console.error('Failed to start Relay API', err);
  process.exit(1);
});
