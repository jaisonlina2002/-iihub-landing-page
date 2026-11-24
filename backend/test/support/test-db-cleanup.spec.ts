import { mkdtemp, mkdir, rm, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { jest } from '@jest/globals';

import { CURRENT_RUN_KEY } from './test-db-safety';

const execFileSync = jest.fn<(...args: unknown[]) => Buffer>();
const connect = jest.fn<() => Promise<void>>();
const close = jest.fn<() => Promise<void>>();
const listDatabases = jest.fn<() => Promise<{ databases: { name: string }[] }>>();
const dropDatabase = jest.fn<() => Promise<boolean>>();
const mongoDb = jest.fn((name: string) => name === 'admin'
  ? { admin: () => ({ listDatabases }) }
  : { dropDatabase });
let temporaryRoot: string;

jest.unstable_mockModule('node:child_process', () => ({ execFileSync }));
jest.unstable_mockModule('node:os', () => ({
  default: { ...os, tmpdir: () => temporaryRoot },
}));
jest.unstable_mockModule('dotenv/config', () => ({}));
jest.unstable_mockModule('mongodb', () => ({
  MongoClient: class {
    connect(): Promise<void> { return connect(); }
    db(name: string) { return mongoDb(name); }
    close(): Promise<void> { return close(); }
  },
}));

let globalSetup: typeof import('./jest-global-setup').default;
let globalTeardown: typeof import('./jest-global-teardown').default;

beforeAll(async () => {
  temporaryRoot = await mkdtemp(path.join(os.tmpdir(), 'iihub-cleanup-unit-'));
  globalSetup = (await import('./jest-global-setup')).default;
  globalTeardown = (await import('./jest-global-teardown')).default;
});

afterAll(async () => {
  await rm(temporaryRoot, { recursive: true, force: true });
});

describe('mocked database cleanup boundaries', () => {
  const savedEnv = {
    DATABASE_URL: process.env.DATABASE_URL,
    MONGODB_URL: process.env.MONGODB_URL,
    TEST_DATABASE_URL: process.env.TEST_DATABASE_URL,
    I2HUB_TEST_RUN_ID: process.env.I2HUB_TEST_RUN_ID,
    I2HUB_TEST_WORKER_DB: process.env.I2HUB_TEST_WORKER_DB,
  };
  const originalCurrentRun = Reflect.get(globalThis, CURRENT_RUN_KEY);
  let time = Date.now();

  beforeEach(() => {
    time += 1;
    jest.spyOn(Date, 'now').mockReturnValue(time);
    execFileSync.mockReset().mockImplementation((_command, args) => {
      if (Array.isArray(args) && args[0] === 'inspect') return Buffer.from('a'.repeat(64));
      return Buffer.from('');
    });
    connect.mockReset().mockResolvedValue(undefined);
    close.mockReset().mockResolvedValue(undefined);
    listDatabases.mockReset().mockResolvedValue({ databases: [] });
    dropDatabase.mockReset().mockResolvedValue(true);
    mongoDb.mockClear();
    process.env.DATABASE_URL = 'postgresql://test:test@localhost:5432/test';
    process.env.MONGODB_URL = 'mongodb://localhost:27017';
    delete process.env.TEST_DATABASE_URL;
  });

  afterEach(() => {
    jest.restoreAllMocks();
    for (const [name, value] of Object.entries(savedEnv)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    Reflect.set(globalThis, CURRENT_RUN_KEY, originalCurrentRun);
  });

  it('creates registered test databases without termination or deletion and cleans attachments', async () => {
    await globalSetup({ maxWorkers: 1 });
    expect(listDatabases).toHaveBeenCalledTimes(1);
    const calls = execFileSync.mock.calls.map(([, args]) => String(args));
    expect(calls.some((args) => args.includes('CREATE DATABASE'))).toBe(true);
    expect(calls.some((args) => /DROP DATABASE|pg_terminate_backend/.test(args))).toBe(false);
    expect(dropDatabase).not.toHaveBeenCalled();

    const runId = process.env.I2HUB_TEST_RUN_ID;
    if (!runId) throw new Error('Missing test run ID');
    const registry = path.join(temporaryRoot, `iihub-jest-db-registry-${process.getuid?.() ?? 'unknown'}`);
    const postgresRecord = path.join(registry, `postgres-iihub_test_r${runId}_1.json`);
    const mongoRecord = path.join(registry, `mongo-iihub_test_r${runId}_1.json`);
    await expect(stat(postgresRecord)).resolves.toBeDefined();
    await expect(stat(mongoRecord)).resolves.toBeDefined();
    const attachments = path.join(temporaryRoot, 'iihub_test_attachments', runId);
    await mkdir(attachments, { recursive: true });
    await writeFile(path.join(attachments, 'fixture'), 'test');
    execFileSync.mockClear();
    mongoDb.mockClear();
    await globalTeardown();
    await expect(stat(attachments)).rejects.toMatchObject({ code: 'ENOENT' });
    expect(execFileSync).not.toHaveBeenCalled();
    expect(mongoDb).not.toHaveBeenCalled();
    expect(dropDatabase).not.toHaveBeenCalled();
    await expect(stat(postgresRecord)).resolves.toBeDefined();
    await expect(stat(mongoRecord)).resolves.toBeDefined();
  });

  it.each(['database replacement', 'ownership mismatch'])(
    'does not access or delete databases after %s',
    async (scenario) => {
      await globalSetup({ maxWorkers: 1 });
      const runId = process.env.I2HUB_TEST_RUN_ID;
      if (!runId) throw new Error('Missing test run ID');
      if (scenario === 'ownership mismatch') {
        const registry = path.join(temporaryRoot, `iihub-jest-db-registry-${process.getuid?.() ?? 'unknown'}`);
        const record = path.join(registry, `postgres-iihub_test_r${runId}_1.json`);
        await writeFile(record, JSON.stringify({ version: 1, kind: 'postgres', name: `iihub_test_r${runId}_1`, server: 'other' }));
      }
      execFileSync.mockReset().mockReturnValue(Buffer.from('replacement identity'));
      connect.mockClear();
      mongoDb.mockClear();
      listDatabases.mockClear();
      listDatabases.mockResolvedValue({ databases: [{ name: `iihub_test_r${runId}_1` }] });
      await globalTeardown();
      expect(execFileSync).not.toHaveBeenCalled();
      expect(connect).not.toHaveBeenCalled();
      expect(listDatabases).not.toHaveBeenCalled();
      expect(dropDatabase).not.toHaveBeenCalled();
    },
  );

  it.each(['connection', 'listing'])('fails setup when MongoDB %s fails', async (failure) => {
    if (failure === 'connection') connect.mockRejectedValueOnce(new Error('connection failed'));
    else listDatabases.mockRejectedValueOnce(new Error('listing failed'));
    await expect(globalSetup({ maxWorkers: 1 })).rejects.toThrow(`${failure} failed`);
    expect(dropDatabase).not.toHaveBeenCalled();
    expect(execFileSync.mock.calls.some(([, args]) => /DROP DATABASE|pg_terminate_backend/.test(String(args)))).toBe(false);
  });

  it('fails setup when a MongoDB worker name already exists', async () => {
    const runId = `${Date.now().toString(36)}${process.pid.toString(36)}`;
    listDatabases.mockResolvedValue({ databases: [{ name: `iihub_test_r${runId}_1` }] });
    await expect(globalSetup({ maxWorkers: 1 })).rejects.toThrow('MongoDB test database already exists');
    expect(dropDatabase).not.toHaveBeenCalled();
  });

  it('fails setup if a MongoDB ownership record cannot be created', async () => {
    const runId = `${Date.now().toString(36)}${process.pid.toString(36)}`;
    const registry = path.join(temporaryRoot, `iihub-jest-db-registry-${process.getuid?.() ?? 'unknown'}`);
    await mkdir(registry, { recursive: true, mode: 0o700 });
    await writeFile(path.join(registry, `mongo-iihub_test_r${runId}_1.json`), '{}', { mode: 0o600 });
    await expect(globalSetup({ maxWorkers: 1 })).rejects.toMatchObject({ code: 'EEXIST' });
    expect(dropDatabase).not.toHaveBeenCalled();
  });

  it('does not perform database operations with TEST_DATABASE_URL', async () => {
    process.env.TEST_DATABASE_URL = 'postgresql://test:test@localhost:5432/override';
    await globalSetup({ maxWorkers: 1 });
    await globalTeardown();
    expect(execFileSync).not.toHaveBeenCalled();
    expect(connect).not.toHaveBeenCalled();
  });

  it('rejects a changed teardown run ID before cleanup', async () => {
    const runId = `${Date.now().toString(36)}${process.pid.toString(36)}`;
    process.env.I2HUB_TEST_RUN_ID = runId;
    Reflect.set(globalThis, CURRENT_RUN_KEY, `${runId}1`);
    await expect(globalTeardown()).rejects.toThrow('does not match setup');
    expect(execFileSync).not.toHaveBeenCalled();
    expect(connect).not.toHaveBeenCalled();
  });
});
