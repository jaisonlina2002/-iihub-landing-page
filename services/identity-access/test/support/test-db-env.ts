// Jest setupFiles - runs before every test file, before the suites' own
// `import 'dotenv/config'`.
//
// Tests must never run against the dev database: they TRUNCATE audit_log,
// leave @iihub.test fixture rows behind, and (before 2026-10-09) silently
// polluted a developer's data. The rules:
//
//   1. TEST_DATABASE_URL, when set, always wins (opt-in override).
//   2. In CI the workflow already exports a throwaway database URL
//      (iihub_aems_test) - never touch it.
//   3. Locally, redirect DATABASE_URL to <same server>/iihub_test, which is
//      created and migrated by `npm run migrate:deploy`.
import 'dotenv/config';

const isCi = process.env.CI === 'true' || process.env.GITHUB_ACTIONS === 'true';

if (process.env.TEST_DATABASE_URL) {
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
} else if (process.env.DATABASE_URL && !isCi) {
  const url = new URL(process.env.DATABASE_URL);
  if (url.pathname !== '/iihub_test') {
    url.pathname = '/iihub_test';
    process.env.DATABASE_URL = url.toString();
  }
}

// Jest runs suites in parallel and each worker boots its own Nest app, hence
// its own Prisma pool. At the production default of 10, four workers could ask
// Postgres (max_connections = 100) for more connections than it has and fail
// with 500s - which is what made TC_AUTH_001 intermittently red. Tests do very
// little work per query, so a small pool costs nothing. ??= keeps an explicit
// DB_POOL_SIZE authoritative.
process.env.DB_POOL_SIZE ??= '3';
