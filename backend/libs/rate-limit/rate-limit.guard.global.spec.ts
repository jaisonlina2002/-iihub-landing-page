import { ExecutionContext } from '@nestjs/common';
import { Response } from 'express';

import type { AuthenticatedRequest } from '../../apps/identity-service/auth/session/session.types';
import { RateLimitService } from './rate-limit.service';
import { RateLimitGuard } from './rate-limit.guard';

/**
 * The guard is global, so what it does to a request that is *not* a sign-in is
 * as important as what it does to one that is. These tests pin both: ordinary
 * traffic is counted per user (never per IP, because a campus is one IP), and
 * the auth buckets are keyed by the identity being used, not the network.
 */
describe('RateLimitGuard', () => {
  const makeContext = (request: Partial<AuthenticatedRequest>) => {
    const headers: Record<string, string> = {};
    const response = {
      header: (name: string, value: string) => {
        headers[name] = value;
      },
    } as unknown as Response;
    const context = {
      switchToHttp: () => ({
        getRequest: () => request as AuthenticatedRequest,
        getResponse: () => response,
      }),
    } as unknown as ExecutionContext;
    return { context, headers };
  };

  const requestFor = (
    path: string,
    extra: Partial<AuthenticatedRequest> = {},
  ) =>
    ({
      ip: '49.36.1.1',
      route: { path },
      ...extra,
    }) as Partial<AuthenticatedRequest>;

  const build = (service: Partial<RateLimitService>) =>
    new RateLimitGuard(service as RateLimitService);

  const allowed = { allowed: true, retryAfter: 1, count: 1 };

  afterEach(() => {
    process.env.NODE_ENV = 'test';
  });

  it('counts authenticated traffic per user id, not per campus IP', async () => {
    process.env.NODE_ENV = 'production';
    const seen: string[] = [];

    const guard = build({
      checkUser: async (userId: string) => {
        seen.push(`user:${userId}`);
        return allowed;
      },
      checkGlobal: async () => {
        seen.push('global');
        return allowed;
      },
      checkIpCeiling: async () => allowed,
    });

    const { context } = makeContext(
      requestFor('/api/feed', {
        auth: { userId: 'user-1', sessionId: 's-1' },
      }),
    );

    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(seen).toEqual(['user:user-1']);
  });

  it('keeps the per-IP tripwire alongside the user bucket', async () => {
    process.env.NODE_ENV = 'production';
    let ceilingIp: string | undefined;

    const guard = build({
      checkUser: async () => allowed,
      checkIpCeiling: async (ip: string) => {
        ceilingIp = ip;
        return allowed;
      },
    });

    const { context } = makeContext(
      requestFor('/api/feed', {
        auth: { userId: 'user-1', sessionId: 's-1' },
      }),
    );

    await guard.canActivate(context);
    expect(ceilingIp).toBe('49.36.1.1');
  });

  it('never applies a sign-up bucket to an ordinary route', async () => {
    process.env.NODE_ENV = 'production';
    const calls: string[] = [];

    const guard = build({
      checkGlobal: async () => {
        calls.push('global');
        return allowed;
      },
      checkRegistration: async () => {
        calls.push('registration');
        return allowed;
      },
    });

    const { context } = makeContext(requestFor('/api/feed'));

    await expect(guard.canActivate(context)).resolves.toBe(true);
    // The old fallback treated every unmatched route as a registration
    // attempt; globally that would have meant 5 requests an hour for the
    // entire API.
    expect(calls).toEqual(['global']);
  });

  it('keys sign-in by the submitted identifier, not the IP', async () => {
    process.env.NODE_ENV = 'production';
    let called: [string, string] | undefined;

    const guard = build({
      checkGlobal: async () => allowed,
      checkLogin: async (identifier: string, ip: string) => {
        called = [identifier, ip];
        return allowed;
      },
    });

    const { context } = makeContext(
      requestFor('/api/auth/login', {
        body: { loginIdentifier: '  Asha@Acme.IN ', password: 'x' },
      } as Partial<AuthenticatedRequest>),
    );

    await guard.canActivate(context);
    expect(called).toEqual(['asha@acme.in', '49.36.1.1']);
  });

  it('falls back to the IP when sign-in sends no usable identifier', async () => {
    process.env.NODE_ENV = 'production';
    let called: [string, string] | undefined;

    const guard = build({
      checkGlobal: async () => allowed,
      checkLogin: async (identifier: string, ip: string) => {
        called = [identifier, ip];
        return allowed;
      },
    });

    const { context } = makeContext(
      requestFor('/api/auth/login', { body: { password: 'x' } } as never),
    );

    await guard.canActivate(context);
    expect(called).toEqual(['49.36.1.1', '49.36.1.1']);
  });

  it('cannot be given key-breaking characters through the identifier', async () => {
    process.env.NODE_ENV = 'production';
    let called: [string, string] | undefined;

    const guard = build({
      checkGlobal: async () => allowed,
      checkLogin: async (identifier: string, ip: string) => {
        called = [identifier, ip];
        return allowed;
      },
    });

    const { context } = makeContext(
      requestFor('/api/auth/login', {
        body: { loginIdentifier: 'a\r\nFLUSHALL:x' },
      } as never),
    );

    await guard.canActivate(context);
    expect(called?.[0]).not.toMatch(/[\s:]/);
  });

  it('does not rate-limit otp/verify, so the wrong-code lockout is reachable', async () => {
    process.env.NODE_ENV = 'production';
    const calls: string[] = [];

    const guard = build({
      checkGlobal: async () => {
        calls.push('global');
        return allowed;
      },
      checkOtp: async () => {
        calls.push('otp');
        return allowed;
      },
    });

    const { context } = makeContext(
      requestFor('/api/auth/otp/verify', {
        body: { identifier: 'asha@acme.in' },
      } as never),
    );

    await guard.canActivate(context);
    expect(calls).toEqual(['global']);
  });

  it('still applies the route bucket in test runs, only the floors are off', async () => {
    process.env.NODE_ENV = 'test';
    const calls: string[] = [];

    const guard = build({
      checkGlobal: async () => {
        calls.push('global');
        throw new Error('floor must not run under NODE_ENV=test');
      },
      checkLogin: async () => {
        calls.push('login');
        return allowed;
      },
    });

    const { context } = makeContext(
      requestFor('/api/auth/login', {
        body: { loginIdentifier: 'a@b.co' },
      } as never),
    );

    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(calls).toEqual(['login']);
  });

  it('refuses with 429 and Retry-After when a bucket is full', async () => {
    process.env.NODE_ENV = 'production';
    const guard = build({
      checkGlobal: async () => allowed,
      checkLogin: async () => ({ allowed: false, retryAfter: 33, count: 6 }),
    });

    const { context, headers } = makeContext(
      requestFor('/api/auth/login', {
        body: { loginIdentifier: 'a@b.co' },
      } as never),
    );

    await expect(guard.canActivate(context)).rejects.toMatchObject({
      status: 429,
      response: {
        statusCode: 429,
        message: 'Too many requests',
        retryAfter: 33,
      },
    } as never);
    expect(headers['Retry-After']).toBe('33');
  });
});
