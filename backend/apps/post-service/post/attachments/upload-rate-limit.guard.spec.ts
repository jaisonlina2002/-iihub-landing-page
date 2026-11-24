import { describe, expect, it, jest } from '@jest/globals';
import { HttpException, type ExecutionContext } from '@nestjs/common';

import type { RateLimitService } from '../../../../libs/rate-limit/rate-limit.service';
import { UploadRateLimitGuard } from './upload-rate-limit.guard';

function context(userId: string | undefined) {
  const headers: Record<string, string> = {};
  const response = { header: (k: string, v: string) => { headers[k] = v; } };
  const ctx = {
    switchToHttp: () => ({
      getRequest: () => ({ auth: userId ? { userId } : undefined }),
      getResponse: () => response,
    }),
  } as unknown as ExecutionContext;
  return { ctx, headers };
}

describe('UploadRateLimitGuard', () => {
  const make = (allowed: boolean, retryAfter = 42) => {
    const checkUpload = jest.fn(async (_userId: string) => ({ allowed, retryAfter, count: 1 }));
    return { guard: new UploadRateLimitGuard({ checkUpload } as unknown as RateLimitService), checkUpload };
  };

  it('lets an upload through while the person is under the limit, keyed by their own id', async () => {
    const { guard, checkUpload } = make(true);
    await expect(guard.canActivate(context('u1').ctx)).resolves.toBe(true);
    expect(checkUpload).toHaveBeenCalledWith('u1');
  });

  it('answers 429 with Retry-After before the file is read', async () => {
    const { guard } = make(false, 42);
    const { ctx, headers } = context('u1');
    const err = await guard.canActivate(ctx).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(HttpException);
    expect((err as HttpException).getStatus()).toBe(429);
    expect(headers['Retry-After']).toBe('42');
  });

  it('leaves a request with no session to the session guard (no bucket by IP or body)', async () => {
    const { guard, checkUpload } = make(false);
    await expect(guard.canActivate(context(undefined).ctx)).resolves.toBe(true);
    expect(checkUpload).not.toHaveBeenCalled();
  });
});
