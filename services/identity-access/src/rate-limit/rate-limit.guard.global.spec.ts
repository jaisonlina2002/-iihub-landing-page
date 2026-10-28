import { ExecutionContext } from '@nestjs/common';
import { Request, Response } from 'express';

import { RateLimitService } from './rate-limit.service';
import { RateLimitGuard } from './rate-limit.guard';

describe('RateLimitGuard global ceiling (M2 sprint-5 security)', () => {
  const makeContext = (request: Partial<Request>) => {
    const headers: Record<string, string> = {};
    let thrown: unknown = null;
    const response = {
      header: (name: string, value: string) => {
        headers[name] = value;
      },
    } as unknown as Response;
    const context = {
      switchToHttp: () => ({
        getRequest: () => request,
        getResponse: () => response,
      }),
    } as unknown as ExecutionContext;
    return { context, headers, thrownRef: { get: () => thrown, set: (v: unknown) => { thrown = v; } } };
  };

  const build = (service: Partial<RateLimitService>) =>
    new RateLimitGuard(service as RateLimitService);

  afterEach(() => {
    process.env.NODE_ENV = 'test';
  });

  it('checks the global floor before any route-specific bucket outside tests', async () => {
    process.env.NODE_ENV = 'production';
    const calls: string[] = [];
    const guard = build({
      checkGlobal: async () => {
        calls.push('global');
        return { allowed: true, retryAfter: 1, count: 3 };
      },
      checkLogin: async () => {
        calls.push('login');
        return { allowed: true, retryAfter: 1, count: 1 };
      },
    });
    const { context } = makeContext({ ip: '1.2.3.4', route: { path: '/api/auth/login' } } as Partial<Request>);
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(calls).toEqual(['global', 'login']);
  });

  it('refuses with 429 and Retry-After when the global ceiling is full', async () => {
    process.env.NODE_ENV = 'production';
    const guard = build({
      checkGlobal: async () => ({ allowed: false, retryAfter: 33, count: 500 }),
    });
    const { context, headers } = makeContext({
      ip: '5.6.7.8',
      route: { path: '/api/anything' },
    } as Partial<Request>);
    await expect(guard.canActivate(context)).rejects.toMatchObject({
      status: 429,
      response: { statusCode: 429, message: 'Too many requests', retryAfter: 33 },
    } as never);
    expect(headers['Retry-After']).toBe('33');
  });

  it('skips the global floor in test runs so jest suites keep working', async () => {
    process.env.NODE_ENV = 'test';
    const guard = build({
      checkGlobal: async () => {
        throw new Error('global check must not run under NODE_ENV=test');
      },
      checkRegistration: async () => ({ allowed: true, retryAfter: 1, count: 1 }),
    });
    const { context } = makeContext({
      ip: '9.9.9.9',
      route: { path: '/api/auth/register' },
    } as Partial<Request>);
    await expect(guard.canActivate(context)).resolves.toBe(true);
  });

  it('falls back to the IP for the OTP bucket when no identifier is sent', async () => {
    process.env.NODE_ENV = 'test';
    const seen: (string | undefined)[] = [];
    const guard = build({
      checkOtp: async (identifier: string) => {
        seen.push(identifier);
        return { allowed: true, retryAfter: 1, count: 1 };
      },
    });
    const { context } = makeContext({
      ip: '7.7.7.7',
      route: { path: '/api/auth/otp/verify' },
    } as Partial<Request>);
    await guard.canActivate(context);
    expect(seen).toEqual(['7.7.7.7']);
  });
});
