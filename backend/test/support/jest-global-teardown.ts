// Removes only the current run's attachment directory; databases are retained.
import { rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';

import { CURRENT_RUN_KEY, requireCurrentRunId } from './test-db-safety';

export default async function globalTeardown(): Promise<void> {
  const runId = process.env.I2HUB_TEST_RUN_ID;
  if (!runId || process.env.TEST_DATABASE_URL) return;
  requireCurrentRunId(runId, Reflect.get(globalThis, CURRENT_RUN_KEY));
  // The run's own attachment folder (see test-db-env.ts) goes with it.
  await rm(path.join(os.tmpdir(), 'iihub_test_attachments', runId), { recursive: true, force: true }).catch(() => undefined);
}
