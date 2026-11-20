/**
 * "Fail in CI, skip local" for specs that need real infrastructure - the
 * same rule audit.service.spec and the session specs follow. A silently
 * skipped test would satisfy "tests pass" without proving anything, so CI
 * must never skip these.
 */
const isCi = () =>
  process.env.CI === 'true' || process.env.GITHUB_ACTIONS === 'true';

const missing = (): string[] => [
  ...(process.env.DATABASE_URL ? [] : ['DATABASE_URL']),
  ...(process.env.REDIS_URL || process.env.REDIS_HOST ? [] : ['REDIS_HOST']),
];

/** `describe` when Postgres and Redis are configured, else `describe.skip`. */
export function describeWithDatabaseAndRedis(suite: string): typeof describe {
  const absent = missing();
  if (absent.length && isCi()) {
    throw new Error(
      `${suite} requires ${absent.join(' and ')}. Skipping it in CI would ` +
        'falsely mark the task done.',
    );
  }
  if (absent.length) {
    // eslint-disable-next-line no-console
    console.warn(
      `[${suite}] ${absent.join(' and ')} not set - these tests are SKIPPED ` +
        'locally. They still run and must pass in CI.',
    );
    return describe.skip as typeof describe;
  }
  return describe;
}
