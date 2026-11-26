import { mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { jest } from '@jest/globals';

import {
  assertOwnedDatabase,
  eligibleDatabase,
  listPostgresSql,
  parseTestDatabaseName,
  requireCurrentRunId,
  requireRunId,
  serverFingerprint,
  STALE_AFTER_MS,
  TestDatabaseRegistry,
} from './test-db-safety';

const now = Date.UTC(2026, 0, 1);
const stamp = now.toString(36);
const runId = `${stamp}${(4321).toString(36)}`;
const worker = `iihub_test_r${runId}_1`;
const template = `iihub_test_r${runId}_tpl`;

describe('test database names', () => {
  it('parses the complete worker and template names', () => {
    expect(parseTestDatabaseName(worker, now)).toEqual({
      name: worker, runId, timestamp: now, pid: 4321, suffix: 1,
    });
    expect(parseTestDatabaseName(template, now)?.suffix).toBe('tpl');
  });

  it.each([
    'iihubXtestXr',
    'iihub_testXr',
    'iihubXtest_r',
  ])('rejects SQL wildcard lookalike prefix %s', (prefix) => {
    expect(parseTestDatabaseName(`${prefix}${runId}_1`, now)).toBeNull();
  });

  it.each([
    '00000000', '--------', 'ZZZZZZZZ', 'mjuohs00 ',
  ])('rejects invalid timestamp %s', (timestamp) => {
    expect(parseTestDatabaseName(`iihub_test_r${timestamp}1_1`, now)).toBeNull();
  });

  it('rejects future timestamps', () => {
    expect(parseTestDatabaseName(`iihub_test_r${(now + 1).toString(36)}1_1`, now)).toBeNull();
  });

  it.each(['', '0', '01', 'ZZ', 'zzzzzzz', '-1'])('rejects invalid PID %s', (pid) => {
    expect(parseTestDatabaseName(`iihub_test_r${stamp}${pid}_1`, now)).toBeNull();
  });

  it.each(['', '0', '01', '-1', '1x', 'TPL', 'tpl_1', '2147483648'])(
    'rejects invalid suffix %s',
    (suffix) => expect(parseTestDatabaseName(`iihub_test_r${runId}_${suffix}`, now)).toBeNull(),
  );

  it.each([
    `${worker}'; DROP DATABASE postgres;--`,
    `${template}\n`,
    `iihub_test_r${runId}_1"`,
    `iihub_test_r${runId}_../postgres`,
  ])('rejects injection or trailing content', (name) => {
    expect(parseTestDatabaseName(name, now)).toBeNull();
  });

  it('validates complete run IDs before building SQL', () => {
    expect(requireRunId(runId, now)).toBe(runId);
    expect(() => requireRunId(`${runId}_1`, now)).toThrow('Invalid');
    expect(requireCurrentRunId(runId, runId)).toBe(runId);
    expect(() => requireCurrentRunId(runId, undefined)).toThrow();
    expect(() => requireCurrentRunId(runId, `${runId}1`)).toThrow();
    expect(() => listPostgresSql(`${runId}'; DROP DATABASE postgres;--`)).toThrow('Invalid');
    expect(listPostgresSql()).toContain("left(datname, length('iihub_test_r')) = 'iihub_test_r'");
    expect(listPostgresSql(runId)).toContain(`length('iihub_test_r${runId}_')`);
    expect(listPostgresSql(runId)).not.toContain('LIKE');
  });

  it('distinguishes stale names from the exact current run', () => {
    const later = now + STALE_AFTER_MS + 1;
    const current = { kind: 'current' as const, runId };
    expect(eligibleDatabase(worker, current)).toBe(true);
    expect(eligibleDatabase(`iihub_test_r${runId}1_1`, current)).toBe(false);
    expect(eligibleDatabase(worker, { kind: 'stale', now: later, isProcessAlive: () => false })).toBe(true);
    expect(eligibleDatabase(worker, { kind: 'stale', now: later - 1, isProcessAlive: () => false })).toBe(false);
    expect(eligibleDatabase(worker, { kind: 'stale', now: later, isProcessAlive: () => true })).toBe(false);
  });

  it('rejects invalid names before consulting ownership', async () => {
    const owns = jest.fn<(name: string) => Promise<boolean>>().mockResolvedValue(true);
    await expect(assertOwnedDatabase(`${worker}';--`, { kind: 'current', runId }, { owns })).rejects.toThrow();
    expect(owns).not.toHaveBeenCalled();
  });
});

describe('test database ownership registry', () => {
  let directory: string;
  const server = serverFingerprint('local-test-server');
  const current = { kind: 'current' as const, runId };

  beforeEach(async () => {
    directory = await mkdtemp(path.join(os.tmpdir(), 'iihub-registry-unit-'));
  });

  afterEach(async () => {
    await rm(directory, { recursive: true, force: true });
  });

  it('authorizes only registered names for the same kind, server, and run', async () => {
    const registry = new TestDatabaseRegistry(directory, 'postgres', server);
    await registry.add(worker);
    await expect(assertOwnedDatabase(worker, current, registry)).resolves.toBeUndefined();
    await expect(assertOwnedDatabase(template, current, registry)).rejects.toThrow();
    await expect(assertOwnedDatabase(worker, { kind: 'current', runId: `${runId}1` }, registry)).rejects.toThrow();
    expect(await new TestDatabaseRegistry(directory, 'mongo', server).owns(worker)).toBe(false);
    expect(await new TestDatabaseRegistry(directory, 'postgres', serverFingerprint('other-server')).owns(worker)).toBe(false);
    expect(await registry.candidates(current)).toEqual([worker]);
    await registry.remove(worker);
    expect(await registry.owns(worker)).toBe(false);
  });

  it('only selects registered stale names, not current or unrecorded names', async () => {
    const registry = new TestDatabaseRegistry(directory, 'mongo', server);
    const old = Date.now() - STALE_AFTER_MS - 1000;
    const oldName = `iihub_test_r${old.toString(36)}1_1`;
    const freshName = `iihub_test_r${Date.now().toString(36)}1_1`;
    const legacy = `iihub_test_r${old.toString(36)}2_1`;
    await registry.add(oldName);
    await registry.add(freshName);
    const stale = { kind: 'stale' as const, now: Date.now(), isProcessAlive: () => false };
    expect(await registry.candidates(stale)).toEqual([oldName]);
    await expect(assertOwnedDatabase(legacy, stale, registry)).rejects.toThrow();
  });

  it('rejects malformed, permissive, or symbolic-link records', async () => {
    const registry = new TestDatabaseRegistry(directory, 'postgres', server);
    const file = path.join(directory, `postgres-${worker}.json`);
    await writeFile(file, '{', { mode: 0o600 });
    expect(await registry.owns(worker)).toBe(false);
    await rm(file);
    const other = path.join(directory, 'other');
    await writeFile(other, '{}', { mode: 0o600 });
    await symlink(other, file);
    expect(await registry.owns(worker)).toBe(false);
    await rm(file);
    await writeFile(file, JSON.stringify({ version: 1, kind: 'postgres', name: worker, server }), { mode: 0o644 });
    expect(await registry.owns(worker)).toBe(false);
  });

  it('refuses to overwrite a record', async () => {
    const registry = new TestDatabaseRegistry(directory, 'postgres', server);
    await registry.add(worker);
    await expect(registry.add(worker)).rejects.toMatchObject({ code: 'EEXIST' });
  });
});
