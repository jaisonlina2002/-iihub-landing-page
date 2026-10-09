import type { AxiosInstance } from 'axios';

import { checkHealth, summariseChecks, type HealthPayload } from './health';

/**
 * Builds a client with the same shape as the shared Axios instance, but with
 * the network call replaced. No test in this file touches a real server.
 */
function fakeClient(
  get: () => Promise<{ data: HealthPayload }>
): AxiosInstance {
  return {
    defaults: { baseURL: 'http://localhost:4000/' },
    get: jest.fn().mockImplementation(get),
  } as unknown as AxiosInstance;
}

describe('summariseChecks', () => {
  it('joins every dependency with its status', () => {
    const payload: HealthPayload = {
      status: 'degraded',
      service: 'identity-access',
      checks: {
        postgresql: { status: 'up' },
        redis: { status: 'down', error: 'timeout' },
      },
    };

    expect(summariseChecks(payload)).toBe('postgresql up · redis down');
  });

  it('returns undefined when there is nothing to summarise', () => {
    expect(
      summariseChecks({ status: 'ok', service: 'identity-access' })
    ).toBeUndefined();
    expect(summariseChecks(undefined)).toBeUndefined();
  });
});

describe('checkHealth', () => {
  it('is ok when the backend reports status "ok"', async () => {
    const client = fakeClient(async () => ({
      data: {
        status: 'ok',
        service: 'identity-access',
        checks: { postgresql: { status: 'up' } },
      },
    }));

    const result = await checkHealth(client);

    expect(result.ok).toBe(true);
    // Trailing slash is trimmed so callers can build URLs from it.
    expect(result.baseURL).toBe('http://localhost:4000');
    expect(result.payload?.service).toBe('identity-access');
    expect(result.error).toBeUndefined();
  });

  it('is not ok when a dependency is down, and names it', async () => {
    const client = fakeClient(async () => ({
      data: {
        status: 'degraded',
        service: 'identity-access',
        checks: { redis: { status: 'down', error: 'timeout' } },
      },
    }));

    const result = await checkHealth(client);

    expect(result.ok).toBe(false);
    expect(result.error).toContain('degraded');
    expect(result.error).toContain('redis (down: timeout)');
  });

  it('captures network failures instead of throwing them', async () => {
    const client = fakeClient(async () => {
      throw new Error('backend down');
    });

    const result = await checkHealth(client);

    expect(result.ok).toBe(false);
    expect(result.error).toBe('backend down');
  });
});
