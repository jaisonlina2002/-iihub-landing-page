// Jest setupFiles - runs before every test file, before the suites' own
// `import 'dotenv/config'`.
//
// Tests must never run against the dev database: they leave audit_log and
// @iihub.test fixture rows behind, and (before 2026-10-09) silently polluted
// a developer's data. The rules:
//
//   1. TEST_DATABASE_URL, when set, always wins (opt-in override).
//   2. In CI the workflow already exports a throwaway database URL
//      (iihub_aems_test) - never touch it.
//   3. Locally, redirect DATABASE_URL to <same server>/iihub_test, which is
//      created and migrated by `npm run migrate:deploy`.
import 'dotenv/config';

import path from 'node:path';
import os from 'node:os';

const isCi = process.env.CI === 'true' || process.env.GITHUB_ACTIONS === 'true';

if (process.env.TEST_DATABASE_URL) {
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL; // CI: shared throwaway database
} else if (process.env.DATABASE_URL && !isCi) {
  const url = new URL(process.env.DATABASE_URL);
  if (process.env.I2HUB_TEST_WORKER_DB) {
    // C.1: each Jest worker owns its database (created by jest-global-setup).
    const worker = process.env.JEST_WORKER_ID ?? '1';
    const run = process.env.I2HUB_TEST_RUN_ID ?? 'x';
    url.pathname = `/iihub_test_r${run}_${worker}`;
  } else if (url.pathname !== '/iihub_test') {
    url.pathname = '/iihub_test';
  }
  process.env.DATABASE_URL = url.toString();
}

// Jest runs suites in parallel and each worker boots its own Nest app, hence
// its own Prisma pool. At the production default of 10, four workers could ask
// Postgres (max_connections = 100) for more connections than it has and fail
// with 500s - which is what made TC_AUTH_001 intermittently red. Tests do very
// little work per query, so a small pool costs nothing. ??= keeps an explicit
// DB_POOL_SIZE authoritative.
process.env.DB_POOL_SIZE ??= '3';

// MongoDB (notifications): tests never touch the dev database "iihub". Locally
// each run and worker gets its own database, dropped by globalTeardown; CI uses
// one throwaway database on its service container.
if (isCi && !process.env.I2HUB_TEST_WORKER_DB) {
  process.env.MONGO_DB = process.env.MONGO_TEST_DB ?? 'iihub_ci_test';
} else if (process.env.I2HUB_TEST_WORKER_DB) {
  process.env.MONGO_DB = `iihub_test_r${process.env.I2HUB_TEST_RUN_ID ?? 'x'}_${process.env.JEST_WORKER_ID ?? '1'}`;
} else {
  process.env.MONGO_DB = 'iihub_test';
}
process.env.MONGO_POOL_SIZE ??= '5';

/**
 * The attachment storage, for the tests only.
 *
 * A suite that boots the whole service also starts its attachment cleanup
 * sweep, and that sweep deletes stored files no row in ITS database
 * references. Pointed at the development folder, a test run reads the
 * development database's rows (it has none) and concludes that a developer's
 * uploaded pictures are orphans - and deletes them. The pictures are then
 * "missing" in the feed, and the card shows "1 file attached" instead.
 *
 * So the tests get a folder of their own, per run and per worker. A suite
 * that wants a specific root sets POST_ATTACHMENTS_DIR itself, in beforeAll,
 * and keeps it: this line only decides the default.
 */
process.env.POST_ATTACHMENTS_DIR = path.join(
  os.tmpdir(),
  'iihub_test_attachments',
  process.env.I2HUB_TEST_RUN_ID ?? 'x',
  process.env.JEST_WORKER_ID ?? '1',
);
