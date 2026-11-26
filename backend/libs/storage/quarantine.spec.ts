import { createHash } from 'node:crypto';
import { Readable } from 'node:stream';

import {
  BACKUP_LEASE_KEY,
  INFECTED_RETENTION_DAYS,
  backupActive,
  infectedColumns,
  legacyInfectedCutoff,
  sha256OfStream,
  unjudgedCutoff,
} from './quarantine';

const DAY = 86_400_000;

describe('infected-file evidence and retention', () => {
  const now = new Date('2026-11-26T12:00:00Z');

  it('keeps an infected file 60 days with its hash, detection and scanner version', () => {
    const cols = infectedColumns('a'.repeat(64), { detection: 'Eicar-Test-Signature', engine: 'ClamAV 1.5.4/28194' }, now);
    expect(INFECTED_RETENTION_DAYS).toBe(60);
    expect(cols.quarantinedUntil.getTime() - now.getTime()).toBe(60 * DAY);
    expect(cols).toMatchObject({
      sha256: 'a'.repeat(64),
      sha256Status: 'computed',
      scanDetection: 'Eicar-Test-Signature',
      scanEngine: 'ClamAV 1.5.4/28194',
    });
  });

  it('trims evidence to the column sizes and allows a scanner that named nothing', () => {
    const cols = infectedColumns('b'.repeat(64), { detection: 'x'.repeat(500), engine: null }, now);
    expect(cols.scanDetection).toHaveLength(128);
    expect(cols.scanEngine).toBeNull();
  });

  it('failed and stalled rows keep the 30-day rule; older infected rows count 60 days from the scan', () => {
    expect(now.getTime() - unjudgedCutoff(now).getTime()).toBe(30 * DAY);
    expect(now.getTime() - legacyInfectedCutoff(now).getTime()).toBe(60 * DAY);
  });

  it('hashes a stream to the same SHA-256 as the bytes', async () => {
    const bytes = Buffer.from('%PDF-1.4 evidence');
    const expected = createHash('sha256').update(bytes).digest('hex');
    expect(await sha256OfStream(Readable.from([bytes.subarray(0, 4), bytes.subarray(4)]))).toBe(expected);
  });
});

describe('backup pause (media:maintenance:backup_active)', () => {
  it('is off without a Redis client (tests, tools)', async () => {
    expect(await backupActive(undefined)).toBe(false);
    expect(await backupActive(null)).toBe(false);
  });

  it('is on while the backup holds the key, off otherwise', async () => {
    const asked: string[] = [];
    const redis = (held: boolean) => ({
      exists: async (key: string) => {
        asked.push(key);
        return held ? 1 : 0;
      },
    });
    expect(await backupActive(redis(true) as never)).toBe(true);
    expect(await backupActive(redis(false) as never)).toBe(false);
    expect(asked).toEqual([BACKUP_LEASE_KEY, BACKUP_LEASE_KEY]);
  });

  it('counts an unreachable Redis as a running backup, so nothing is deleted', async () => {
    const down = { exists: async () => Promise.reject(new Error('ECONNREFUSED')) };
    expect(await backupActive(down as never)).toBe(true);
  });
});
