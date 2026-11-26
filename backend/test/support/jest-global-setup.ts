// Jest globalSetup: per-run, per-worker test databases (C.1).
//
// All suites used to share iihub_test, and parallel workers polluted each
// other's rows. Now every jest *run* gets its own set of databases
//   iihub_test_r<runId>_<workerId>
// cloned from one freshly migrated template database. Because the names carry a
// run id, two jest invocations on one machine (two terminals, two sessions)
// use different names. Databases are not dropped automatically: a name and a
// registry record cannot prove that the database has not been replaced.
//
// Only active locally: when TEST_DATABASE_URL is set (CI), the workflow's
// single throwaway database is used unchanged (see test-db-env.ts).

import 'dotenv/config';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';

import { MongoClient } from 'mongodb';

import { mongoUrl } from '../../libs/database/mongo/mongo.client';
import {
  assertOwnedDatabase,
  CURRENT_RUN_KEY,
  eligibleDatabase,
  parseTestDatabaseName,
  requireRunId,
  serverFingerprint,
  TestDatabaseRegistry,
} from './test-db-safety';

const registryDirectory = path.join(os.tmpdir(), `iihub-jest-db-registry-${process.getuid?.() ?? 'unknown'}`);

function mongoRegistry(): TestDatabaseRegistry {
  const url = mongoUrl();
  const separator = url.indexOf('://');
  if (separator < 0) throw new Error('Invalid MongoDB server URL');
  const authority = url.slice(separator + 3).split(/[/?]/, 1)[0];
  const hosts = authority.slice(authority.lastIndexOf('@') + 1).toLowerCase();
  if (!hosts) throw new Error('Invalid MongoDB server URL');
  return new TestDatabaseRegistry(registryDirectory, 'mongo', serverFingerprint(`${url.slice(0, separator)}://${hosts}`));
}

async function registerMongoWorkers(runId: string, workers: number, registry: TestDatabaseRegistry): Promise<void> {
  const names = Array.from({ length: workers }, (_, index) => `iihub_test_r${runId}_${index + 1}`);
  for (const name of names) {
    if (!parseTestDatabaseName(name)) throw new Error('Invalid MongoDB test database name');
  }
  const client = new MongoClient(mongoUrl(), { serverSelectionTimeoutMS: 3_000 });
  try {
    await client.connect();
    const { databases } = await client.db('admin').admin().listDatabases({ nameOnly: true });
    const existing = new Set(databases.map(({ name }) => name));
    if (names.some((name) => existing.has(name))) throw new Error('MongoDB test database already exists');
    for (const name of names) await registry.add(name);
  } finally {
    await client.close();
  }
}

export function baseUrl(): URL {
  if (process.env.DATABASE_URL) return new URL(process.env.DATABASE_URL);
  return new URL('postgresql://iihub:Local1234@localhost:5432/iihub_test');
}

type SqlTarget = { kind: 'docker'; containerId: string } | { kind: 'host' };

function sqlTarget(): SqlTarget {
  try {
    const id = execFileSync('docker', [
      'inspect', '--format', '{{.Id}}', process.env.PG_CONTAINER ?? 'iihub-postgres',
    ], { stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();
    if (!/^[0-9a-f]{12,64}$/.test(id)) throw new Error('Invalid PostgreSQL container ID');
    return { kind: 'docker', containerId: id };
  } catch (error) {
    const failure = error as NodeJS.ErrnoException & { stderr?: Buffer };
    const message = failure.stderr?.toString() ?? '';
    if (
      failure.code === 'ENOENT' ||
      /no such (container|object)|cannot connect to the docker daemon/i.test(message)
    ) return { kind: 'host' };
    throw error;
  }
}

function postgresRegistry(target: SqlTarget): TestDatabaseRegistry {
  const base = baseUrl();
  const identity = target.kind === 'docker'
    ? `docker:${target.containerId}:${base.username}`
    : `host:${base.hostname}:${base.port || '5432'}:${base.username}`;
  return new TestDatabaseRegistry(registryDirectory, 'postgres', serverFingerprint(identity));
}

/** Run SQL only on the server selected for this run. */
function runSql(sql: string, target: SqlTarget): string {
  const base = baseUrl();
  if (target.kind === 'docker') {
    return execFileSync(
      'docker',
      ['exec', '-i', target.containerId, 'psql', '-v', 'ON_ERROR_STOP=1', '-U', decodeURIComponent(base.username), '-d', 'postgres', '-At', '-c', sql],
      { stdio: ['ignore', 'pipe', 'pipe'] },
    ).toString();
  }
  return execFileSync('psql', [
    '-v', 'ON_ERROR_STOP=1', '-At', '-h', base.hostname, '-p', base.port || '5432',
    '-U', decodeURIComponent(base.username), '-d', 'postgres', '-c', sql,
  ], {
    env: { ...process.env, PGPASSWORD: decodeURIComponent(base.password) },
    stdio: ['ignore', 'pipe', 'pipe'],
  }).toString();
}

function setupContext(runId: string): {
  policy: { kind: 'current'; runId: string };
  target: SqlTarget;
  postgres: TestDatabaseRegistry;
  mongo: TestDatabaseRegistry;
} {
  requireRunId(runId);
  const target = sqlTarget();
  return {
    policy: { kind: 'current', runId },
    target,
    postgres: postgresRegistry(target),
    mongo: mongoRegistry(),
  };
}

export default async function globalSetup(globalConfig?: { maxWorkers?: number }): Promise<void> {
  if (process.env.TEST_DATABASE_URL) return; // CI: shared throwaway database

  const workers = Math.max(1, globalConfig?.maxWorkers ?? 4);
  const timestamp = Date.now().toString(36);
  if (timestamp.length !== 8) throw new Error('Unsupported test database timestamp width');
  const runId = requireRunId(`${timestamp}${process.pid.toString(36)}`);
  Reflect.set(globalThis, CURRENT_RUN_KEY, runId);
  process.env.I2HUB_TEST_RUN_ID = runId; // workers inherit this
  process.env.I2HUB_TEST_WORKER_DB = '1';

  const context = setupContext(runId);

  const base = baseUrl();
  const root = process.cwd();
  const prismaBin = path.join(root, 'node_modules', 'prisma', 'build', 'index.js');
  const tpl = `iihub_test_r${runId}_tpl`;
  if (!eligibleDatabase(tpl, context.policy)) throw new Error('Invalid PostgreSQL test database name');
  const tplUrl = new URL(`/${tpl}`, base);

  runSql(`CREATE DATABASE "${tpl}";`, context.target);
  await context.postgres.add(tpl);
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
  await assertOwnedDatabase(tpl, context.policy, context.postgres);
  for (let i = 1; i <= workers; i += 1) {
    const name = `iihub_test_r${runId}_${i}`;
    if (!eligibleDatabase(name, context.policy)) throw new Error('Invalid PostgreSQL test database name');
    runSql(`CREATE DATABASE "${name}" TEMPLATE "${tpl}";`, context.target);
    await context.postgres.add(name);
  }
  await registerMongoWorkers(runId, workers, context.mongo);
}
