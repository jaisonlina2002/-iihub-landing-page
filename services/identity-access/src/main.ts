import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { AppModule, ObserveInstrument, observeEnabled } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(
    AppModule,
    // Same gate as ObserveModule in app.module.ts: no keys, no agent.
    observeEnabled ? { instrument: ObserveInstrument } : {},
  );

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  // The Next.js app runs on different origins (host http://localhost:3000,
  // docker http://localhost:3100), so the browser needs explicit permission to
  // call this API directly. Requests routed through the /api/health proxy are
  // same-origin and unaffected.
  // Set CORS_ORIGINS to a comma separated list to restrict allowed origins.
  const configuredOrigins = process.env.CORS_ORIGINS?.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  app.enableCors({
    origin:
      configuredOrigins && configuredOrigins.length > 0
        ? configuredOrigins
        : true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Accept', 'Authorization'],
    credentials: true,
  });

  await app.listen(process.env.PORT ?? 4000);
}
bootstrap();
