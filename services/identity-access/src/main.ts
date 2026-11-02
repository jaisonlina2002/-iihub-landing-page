import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';

import { AppModule, ObserveInstrument, observeEnabled } from './app.module';

/**
 * Headers every response carries, including 4xx/5xx.
 *
 * These are cheap and they close the most common session-theft path: without
 * HSTS the very first request to the API can be downgraded to plain HTTP, and
 * that is how an httpOnly cookie is actually stolen. `nosniff` stops a browser
 * from re-interpreting a JSON body as HTML, and `DENY` makes sure no one can
 * frame the API. There is no CSP with inline allowances to get wrong here -
 * this service only ever returns JSON, so `default-src 'none'` is exact.
 *
 * HSTS is production-only so a local http://localhost:4000 setup keeps working.
 */
function securityHeaders() {
  return (_request: Request, response: Response, next: NextFunction) => {
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('X-Frame-Options', 'DENY');
    response.setHeader('Referrer-Policy', 'no-referrer');
    response.setHeader(
      'Permissions-Policy',
      'camera=(), microphone=(), geolocation=()',
    );
    response.setHeader(
      'Content-Security-Policy',
      "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    );

    if (process.env.NODE_ENV === 'production') {
      response.setHeader(
        'Strict-Transport-Security',
        'max-age=63072000; includeSubDomains',
      );
    }

    next();
  };
}

async function bootstrap() {
  const app = await NestFactory.create(
    AppModule,
    // Same gate as ObserveModule in app.module.ts: no keys, no agent.
    observeEnabled ? { instrument: ObserveInstrument } : {},
  );

  // Do not advertise the stack: Express is a known fingerprint for scanners.
  app.getHttpAdapter().getInstance().disable('x-powered-by');
  app.use(securityHeaders());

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

  // Behind a reverse proxy (Caddy on staging) every request arrives from the
  // proxy's address. Trust exactly one hop so request.ip is the real client;
  // without it all users share one IP and therefore one rate-limit bucket
  // (5 sign-ups per hour for the whole site). Off by default: trusting
  // X-Forwarded-For with no proxy in front would let anyone spoof their IP.
  if (process.env.TRUST_PROXY === '1') {
    app.getHttpAdapter().getInstance().set('trust proxy', 1);
  }

  await app.listen(process.env.PORT ?? 4000);
}
bootstrap();
