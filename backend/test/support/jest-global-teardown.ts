// Drops the per-run worker databases created by jest-global-setup.ts.
import { rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';

import { dropDb, dropMongoDbs, runSql } from './jest-global-setup';

export default async function globalTeardown(): Promise<void> {
  const runId = process.env.I2HUB_TEST_RUN_ID;
  if (!runId || process.env.TEST_DATABASE_URL) return;
  const names = runSql(`SELECT datname FROM pg_database WHERE datname LIKE 'iihub_test_r${runId}_%';`).split('\n').filter(Boolean);
  for (const n of names) dropDb(n);
  await dropMongoDbs((name) => name.startsWith(`iihub_test_r${runId}_`));
  // The run's own attachment folder (see test-db-env.ts) goes with it.
  await rm(path.join(os.tmpdir(), 'iihub_test_attachments', runId), { recursive: true, force: true }).catch(() => undefined);
}
