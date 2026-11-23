// Jest globalSetup: per-run, per-worker test databases (C.1).
//
// All suites used to share iihub_test, and parallel workers polluted each
// other's rows. Now every jest *run* gets its own set of databases
//   iihub_test_r<runId>_<workerId>
// cloned from one freshly migrated template database. Because the names carry a
// run id, two jest invocations on one machine (two terminals, two sessions)
// never drop or write each other's data. globalTeardown drops them; databases
// left behind by a killed run are swept here once they are 12h old.
//
// Only active locally: when TEST_DATABASE_URL is set (CI), the workflow's
// single throwaway database is used unchanged (see test-db-env.ts).

import 'dotenv/config';
import { execFileSync } from 'node:child_process';
import path from 'node:path';

import { MongoClient } from 'mongodb';

import { mongoUrl } from '../../libs/database/mongo/mongo.client';

/** Drops the MongoDB test databases whose names match. Never fails the run. */
export async function dropMongoDbs(match: (name: string) => boolean): Promise<void> {
  const client = new MongoClient(mongoUrl(), { serverSelectionTimeoutMS: 3_000 });
  try {
    await client.connect();
    const { databases } = await client.db('admin').admin().listDatabases({ nameOnly: true });
    for (const { name } of databases) {
      if (name.startsWith('iihub_test') && match(name)) await client.db(name).dropDatabase();
    }
  } catch {
    // MongoDB not reachable: nothing to clean up.
  } finally {
    await client.close().catch(() => undefined);
  }
}

export function baseUrl(): URL {
  if (process.env.DATABASE_URL) return new URL(process.env.DATABASE_URL);
  return new URL('postgresql://iihub:Local1234@localhost:5432/iihub_test');
}

/** Run SQL on the maintenance database; returns stdout. */
export function runSql(sql: string): string {
  const base = baseUrl();
  try {
    return execFileSync(
      'docker',
      ['exec', '-i', process.env.PG_CONTAINER ?? 'iihub-postgres', 'psql', '-U', base.username, '-d', 'postgres', '-At', '-c', sql],
      { stdio: ['ignore', 'pipe', 'pipe'] },
    ).toString();
  } catch {
    return execFileSync('psql', ['-v', 'ON_ERROR_STOP=1', '-At', '-h', 'localhost', '-U', base.username, '-d', 'postgres', '-c', sql], {
      env: { ...process.env, PGPASSWORD: base.password },
      stdio: ['ignore', 'pipe', 'pipe'],
    }).toString();
  }
}

export function dropDb(name: string): void {
  runSql(`SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${name}' AND pid <> pg_backend_pid();`);
  runSql(`DROP DATABASE IF EXISTS "${name}";`);
}

export default async function globalSetup(globalConfig?: { maxWorkers?: number }): Promise<void> {
  if (process.env.TEST_DATABASE_URL) return; // CI: shared throwaway database

  const workers = Math.max(1, globalConfig?.maxWorkers ?? 4);
  const runId = `${Date.now().toString(36)}${process.pid.toString(36)}`;
  process.env.I2HUB_TEST_RUN_ID = runId; // workers inherit this
  process.env.I2HUB_TEST_WORKER_DB = '1';

  // Sweep databases abandoned by crashed runs (>12h old).
  const names = runSql(`SELECT datname FROM pg_database WHERE datname LIKE 'iihub_test_r%';`).split('\n').filter(Boolean);
  const stale = (n: string) => {
    // run id = 8 base36 chars of the start time + pid
    const ts = parseInt(n.slice('iihub_test_r'.length, 'iihub_test_r'.length + 8), 36);
    return Number.isFinite(ts) && Date.now() - ts > 12 * 3600_000;
  };
  for (const n of names) if (stale(n)) dropDb(n);
  await dropMongoDbs((n) => n.startsWith('iihub_test_r') && stale(n));

  const base = baseUrl();
  const root = process.cwd();
  const prismaBin = path.join(root, 'node_modules', 'prisma', 'build', 'index.js');
  const tpl = `iihub_test_r${runId}_tpl`;
  const tplUrl = new URL(`/${tpl}`, base);

  runSql(`CREATE DATABASE "${tpl}";`);
  // Retry once: a transient failure must not kill the run.
  for (let attempt = 1; ; attempt += 1) {
    try {
      execFileSync(process.execPath, [prismaBin, 'migrate', 'deploy'], {
        cwd: root,
        env: { ...process.env, DATABASE_URL: tplUrl.toString() },
        stdio: 'pipe',
      });
      break;
    } catch (err) {
      const e = err as { stdout?: Buffer; stderr?: Buffer };
      if (attempt >= 2) {
        process.stderr.write(`${e.stdout ?? ''}${e.stderr ?? ''}`);
        throw err;
      }
    }
  }
  runSql(`SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${tpl}' AND pid <> pg_backend_pid();`);
  for (let i = 1; i <= workers; i += 1) {
    runSql(`CREATE DATABASE "iihub_test_r${runId}_${i}" TEMPLATE "${tpl}";`);
  }
  dropDb(tpl);
}
