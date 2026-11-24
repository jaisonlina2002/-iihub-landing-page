import { createHash } from 'node:crypto';
import { lstat, mkdir, readFile, readdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';

const PREFIX = 'iihub_test_r';
const NAME = /^iihub_test_r([1-9a-z][0-9a-z]{7})([1-9a-z][0-9a-z]{0,6})_(tpl|[1-9][0-9]{0,9})$/;
const MAX_INTEGER = 2_147_483_647;
export const STALE_AFTER_MS = 12 * 60 * 60 * 1000;

export interface TestDatabaseName {
  name: string;
  runId: string;
  timestamp: number;
  pid: number;
  suffix: 'tpl' | number;
}

export function parseTestDatabaseName(name: string, now = Date.now()): TestDatabaseName | null {
  const match = NAME.exec(name);
  if (!match || match[0] !== name || name.length > 63) return null;
  const timestamp = parseInt(match[1], 36);
  const pid = parseInt(match[2], 36);
  const suffix = match[3] === 'tpl' ? 'tpl' : Number(match[3]);
  if (
    !Number.isSafeInteger(timestamp) || timestamp > now ||
    !Number.isSafeInteger(pid) || pid <= 0 || pid > MAX_INTEGER ||
    (typeof suffix === 'number' && (!Number.isSafeInteger(suffix) || suffix > MAX_INTEGER))
  ) return null;
  return { name, runId: match[1] + match[2], timestamp, pid, suffix };
}

export function requireRunId(runId: string, now = Date.now()): string {
  const parsed = parseTestDatabaseName(`${PREFIX}${runId}_tpl`, now);
  if (!parsed || parsed.runId !== runId) throw new Error('Invalid test database run ID');
  return parsed.runId;
}

export const CURRENT_RUN_KEY = Symbol.for('iihub.jest.databaseRunId');

export function requireCurrentRunId(runId: string, createdRunId: unknown): string {
  if (runId !== createdRunId) throw new Error('Test database run ID does not match setup');
  return requireRunId(runId);
}

export type CleanupPolicy =
  | { kind: 'current'; runId: string }
  | { kind: 'stale'; now: number; isProcessAlive: (pid: number) => boolean };

export function isProcessAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === 'ESRCH') return false;
    if (code === 'EPERM') return true;
    throw error;
  }
}

export function eligibleDatabase(name: string, policy: CleanupPolicy): boolean {
  const now = policy.kind === 'stale' ? policy.now : Date.now();
  const parsed = parseTestDatabaseName(name, now);
  if (!parsed) return false;
  if (policy.kind === 'current') {
    return parsed.runId === requireRunId(policy.runId, now);
  }
  return now - parsed.timestamp > STALE_AFTER_MS && !policy.isProcessAlive(parsed.pid);
}

export function listPostgresSql(runId?: string): string {
  const prefix = runId === undefined ? PREFIX : `${PREFIX}${requireRunId(runId)}_`;
  return `SELECT datname FROM pg_database WHERE left(datname, length('${prefix}')) = '${prefix}';`;
}

export type DatabaseKind = 'postgres' | 'mongo';

/** Hash only non-secret server identity, never credentials. */
export function serverFingerprint(identity: string): string {
  return createHash('sha256').update(identity).digest('hex');
}

/**
 * One exclusive record per known database. Unrecorded or malformed entries
 * never authorize a drop; records are bound to one database server.
 */
export class TestDatabaseRegistry {
  constructor(
    private readonly directory: string,
    private readonly kind: DatabaseKind,
    private readonly server: string,
  ) {
    if (!/^[0-9a-f]{64}$/.test(server)) throw new Error('Invalid registry server identity');
  }

  private async ensureDirectory(): Promise<void> {
    await mkdir(this.directory, { recursive: true, mode: 0o700 });
    const stat = await lstat(this.directory);
    if (
      !stat.isDirectory() || stat.isSymbolicLink() ||
      typeof process.getuid !== 'function' || stat.uid !== process.getuid() ||
      (stat.mode & 0o077) !== 0
    ) throw new Error('Unsafe test database registry directory');
  }

  private file(name: string): string {
    if (!parseTestDatabaseName(name)) throw new Error('Invalid test database name');
    return path.join(this.directory, `${this.kind}-${name}.json`);
  }

  async add(name: string): Promise<void> {
    await this.ensureDirectory();
    const file = this.file(name);
    await writeFile(file, JSON.stringify({ version: 1, kind: this.kind, name, server: this.server }), {
      flag: 'wx',
      mode: 0o600,
    });
  }

  async owns(name: string): Promise<boolean> {
    await this.ensureDirectory();
    const file = this.file(name);
    try {
      const stat = await lstat(file);
      const uid = process.getuid?.();
      if (
        !stat.isFile() || stat.isSymbolicLink() || uid === undefined || stat.uid !== uid ||
        (stat.mode & 0o077) !== 0 || stat.size > 1024
      ) return false;
      const record: unknown = JSON.parse(await readFile(file, 'utf8'));
      if (!record || typeof record !== 'object') return false;
      const value = record as Record<string, unknown>;
      return value.version === 1 && value.kind === this.kind && value.name === name && value.server === this.server;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT' || error instanceof SyntaxError) return false;
      throw error;
    }
  }

  async candidates(policy: CleanupPolicy): Promise<string[]> {
    await this.ensureDirectory();
    const prefix = `${this.kind}-`;
    const result: string[] = [];
    for (const entry of await readdir(this.directory)) {
      if (!entry.startsWith(prefix) || !entry.endsWith('.json')) continue;
      const name = entry.slice(prefix.length, -5);
      if (eligibleDatabase(name, policy) && await this.owns(name)) result.push(name);
    }
    return result;
  }

  async remove(name: string): Promise<void> {
    if (!await this.owns(name)) throw new Error('Test database is not registered');
    await unlink(this.file(name));
  }
}

export async function assertOwnedDatabase(
  name: string,
  policy: CleanupPolicy,
  registry: Pick<TestDatabaseRegistry, 'owns'>,
): Promise<void> {
  if (!eligibleDatabase(name, policy) || !await registry.owns(name)) {
    throw new Error('Test database is not eligible for deletion');
  }
}
