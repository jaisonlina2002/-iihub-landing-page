import { jest } from '@jest/globals';

/**
 * Shared by the session specs. Lives under test/ so it is never built or
 * counted as app code.
 *
 * "Fail in CI, skip local" - same rule as audit.service.spec: these tests
 * prove the gate behaviour, so CI must never silently skip them.
 */
export function describeWithRedis(): typeof describe {
  const configured = Boolean(process.env.REDIS_URL || process.env.REDIS_HOST);
  const isCi =
    process.env.CI === 'true' || process.env.GITHUB_ACTIONS === 'true';

  if (!configured && isCi) {
    throw new Error(
      'Session tests require REDIS_HOST or REDIS_URL. They prove the ' +
        'session gate; skipping them in CI would falsely mark it done.',
    );
  }
  if (!configured) {
    // eslint-disable-next-line no-console
    console.warn(
      '[session specs] REDIS_HOST/REDIS_URL not set - Redis-backed tests ' +
        'are SKIPPED locally. They still run and must pass in CI.',
    );
  }
  return configured ? describe : (describe.skip as typeof describe);
}

/**
 * Replaces Date.now(), which both the session scripts' `now` and
 * jsonwebtoken's iat/exp checks read, so one call moves every clock at once.
 */
export function useTestClock() {
  let now = Date.UTC(2026, 9, 7, 9, 0, 0);
  const spy = jest.spyOn(Date, 'now').mockImplementation(() => now);
  return {
    advanceMinutes(minutes: number) {
      now += minutes * 60 * 1000;
    },
    advanceSeconds(seconds: number) {
      now += seconds * 1000;
    },
    restore() {
      spy.mockRestore();
    },
  };
}
