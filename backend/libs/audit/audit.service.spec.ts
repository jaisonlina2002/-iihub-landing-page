/// <reference types="jest" />

// Loaded first so the DATABASE_URL check below sees real values locally.
// Without it every DB-backed test would silently skip on a laptop.
import 'dotenv/config';

import { Test, TestingModule } from '@nestjs/testing';
import { readdirSync, readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { AuditModule } from './audit.module';
import { AuditService } from './audit.service';
import { PrismaModule } from '../database/postgres/prisma.module';
import { PrismaService } from '../database/postgres/prisma.service';

const databaseUrl = process.env.DATABASE_URL;
const isCi =
  process.env.CI === 'true' ||
  process.env.GITHUB_ACTIONS === 'true' ||
  process.env.VERCEL === '1';

// "Fail in CI, skip local". A silently-skipped test would satisfy the
// "tests pass" checkbox without proving anything, so CI must never skip.
if (!databaseUrl && isCi) {
  throw new Error(
    'audit_log tests require DATABASE_URL. These tests prove the ' +
      'append-only invariant; skipping them in CI would falsely mark ' +
      'M2-3-03 as finished.',
  );
}

if (!databaseUrl) {
  // eslint-disable-next-line no-console
  console.warn(
    '[audit.service.spec] DATABASE_URL not set - DB-backed tests are ' +
      'SKIPPED locally. They still run and must pass in CI.',
  );
}

const describeDb = databaseUrl ? describe : describe.skip;

describe('AuditService', () => {
  let service: AuditService;
  let prisma: PrismaService;
  let actorId: string;
  const entityId = randomUUID();

  beforeAll(async () => {
    const module: TestingModule = await Test.createTestingModule({
      imports: [PrismaModule, AuditModule],
    }).compile();

    service = module.get<AuditService>(AuditService);
    prisma = module.get<PrismaService>(PrismaService);

    const actor = await prisma.user.create({
      data: {
        fullName: 'Audit Fixture',
        firstName: 'Audit',
        lastName: 'Fixture',
        // users.username is NOT NULL (M2-4-01); random tail keeps re-runs unique.
        username: `audit${randomUUID().replace(/-/g, '').slice(0, 12)}`,
        email: `audit-${randomUUID()}@iihub.test`,
        accountRole: ['student'],
        consentAt: new Date(),
      },
    });
    actorId = actor.id;
  }, 60000);

  afterAll(async () => {
    if (!databaseUrl) return;
    // This used to TRUNCATE audit_log so the fixture actor could be deleted
    // (the append-only trigger blocks DELETE, and the actor FK is RESTRICT).
    // But audit_log is shared with every other spec, and Jest runs spec files
    // in parallel workers: the truncate wiped rows other specs had just
    // written, which failed them at random in CI ("audit row is null").
    // The fixture actor and its rows are uniquely named, so they are simply
    // left behind in the throwaway test database.
    await prisma.$disconnect();
  }, 60000);

  describe('unit: surface', () => {
    it('exposes no update or delete path', () => {
      for (const verb of ['update', 'updateMany', 'delete', 'deleteMany', 'upsert']) {
        expect(
          (service as unknown as Record<string, unknown>)[verb],
        ).toBeUndefined();
      }
    });

    it('exposes logAction and a read method', () => {
      expect(typeof service.logAction).toBe('function');
      expect(typeof service.listByTarget).toBe('function');
    });
  });

  describeDb('database: append-only', () => {
    it('stores the outcome: success by default, failure when given, nothing else', async () => {
      const ref = randomUUID();
      await service.logAction({ actorType: 'system', action: 'login', entityType: 'user', entityId: ref });
      await service.logAction({
        action: 'login_failed',
        actorType: 'user',
        entityType: 'user',
        result: 'failure',
      });

      const [ok] = await service.listByTarget('user', ref);
      expect(ok.result).toBe('success');

      // A failed sign-in for an unknown email has no actor and no entity.
      const failed = await prisma.auditLog.findFirstOrThrow({
        where: { action: 'login_failed', actorId: null },
      });
      expect(failed).toMatchObject({ result: 'failure', actorId: null, entityId: null });

      // The CHECK rejects any other value, even from raw SQL.
      await expect(
        prisma.$executeRawUnsafe(
          `INSERT INTO "audit_log" ("event_id", "actor_type", "action", "result") VALUES (gen_random_uuid(), 'system', 'x', 'maybe')`,
        ),
      ).rejects.toThrow();
    });

    it('stores the session id so one login session can be traced end to end', async () => {
      const ref = randomUUID();
      const sessionId = randomUUID();
      await service.logAction({ actorType: 'system', action: 'login', entityType: 'user', entityId: ref, sessionId });
      await service.logAction({ actorType: 'system', action: 'logout', entityType: 'user', entityId: ref, sessionId });
      await service.logAction({ actorType: 'system', action: 'login_failed', entityType: 'user', entityId: ref });

      const inSession = await prisma.auditLog.findMany({ where: { sessionId }, orderBy: { timestamp: 'asc' } });
      expect(inSession.map((r) => r.action)).toEqual(['login', 'logout']);

      // Rows written without a session (system work, failed logins) keep it null.
      const none = await prisma.auditLog.findFirstOrThrow({ where: { entityId: ref, action: 'login_failed' } });
      expect(none.sessionId).toBeNull();
    });

    it('records approve, reject and role_change as 3 rows', async () => {
      await service.logAction({
        actorId: actorId,
        action: 'approve',
        entityType: 'institution',
        entityId,
        newValue: { verificationStatus: 'verified' },
        ipAddress: '127.0.0.1',
      });
      await service.logAction({
        actorId: actorId,
        action: 'reject',
        entityType: 'institution',
        entityId,
        oldValue: { verificationStatus: 'pending' },
        newValue: { verificationStatus: 'rejected' },
      });
      await service.logAction({
        actorId: actorId,
        action: 'role_change',
        entityType: 'user',
        entityId,
        oldValue: { accountRole: 'student' },
        newValue: { accountRole: 'mentor' },
      });

      const total = await prisma.auditLog.count({
        where: { actorId: actorId },
      });
      expect(total).toBe(3);

      const rows = await prisma.auditLog.findMany({
        where: { actorId: actorId },
        orderBy: { timestamp: 'asc' },
      });
      expect(rows.map((r) => r.action)).toEqual([
        'approve',
        'reject',
        'role_change',
      ]);

      // jsonb columns survive the round trip.
      expect(rows[1]!.oldValue).toEqual({ verificationStatus: 'pending' });
      expect(rows[1]!.newValue).toEqual({ verificationStatus: 'rejected' });
      expect(rows[0]!.ipAddress).toBe('127.0.0.1');
      expect(rows[0]!.timestamp).toBeInstanceOf(Date);
    });

    it('reads back by target', async () => {
      const byTarget = await service.listByTarget('institution', entityId);
      expect(byTarget.map((r) => r.action)).toEqual(['approve', 'reject']);

      const byActorTarget = await service.listByTarget('user', entityId);
      expect(byActorTarget.map((r) => r.action)).toEqual(['role_change']);
    });

    it('rejects UPDATE', async () => {
      const [row] = await service.listByTarget('institution', entityId);
      expect(row).toBeDefined();

      await expect(
        prisma.auditLog.updateMany({
          where: { id: row!.id },
          data: { action: 'suspend' },
        }),
      ).rejects.toThrow(/append-only/i);

      // The rejected write left nothing behind.
      const after = await service.listByTarget('institution', entityId);
      expect(after[0]!.action).toBe('approve');
    });

    it('rejects DELETE', async () => {
      const [row] = await service.listByTarget('institution', entityId);
      expect(row).toBeDefined();

      await expect(
        prisma.auditLog.deleteMany({ where: { id: row!.id } }),
      ).rejects.toThrow(/append-only/i);

      const still = await service.listByTarget('institution', entityId);
      expect(still).toHaveLength(2);
    });

    it('still rejects a raw SQL DELETE', async () => {
      await expect(
        prisma.$executeRaw`DELETE FROM "audit_log" WHERE "actor_id" = ${actorId}`,
      ).rejects.toThrow(/append-only/i);

      const total = await prisma.auditLog.count({
        where: { actorId: actorId },
      });
      expect(total).toBe(3);
    });
  });

  describeDb('TC_ADM_004 - Compliance & Audit Logs', () => {
    const target = randomUUID();
    // Unique per run: audit rows are append-only and are no longer wiped
    // between runs, so a fixed address would match earlier runs' rows too.
    const ip = `198.51.${Math.floor(Math.random() * 256)}.${Math.floor(Math.random() * 254) + 1}`;

    // Expected Result: "Complete immutable audit log entries with timestamp,
    // Actor ID, IP Address, Action, and Before/After payloads."
    it('captures timestamp, Actor ID, IP Address, Action and Before/After payloads', async () => {
      await service.logAction({
        actorId: actorId,
        action: 'role_change',
        entityType: 'user',
        entityId: target,
        oldValue: { accountRole: ['student'], accountState: 'pending_verification' },
        newValue: { accountRole: 'mentor', accountState: 'active' },
        ipAddress: ip,
      });

      const [entry] = await service.listByTarget('user', target);

      expect(entry).toBeDefined();
      expect(entry!.timestamp).toBeInstanceOf(Date); // timestamp
      expect(entry!.actorId).toBe(actorId); // Actor ID
      expect(entry!.ipAddress).toBe(ip); // IP Address
      expect(entry!.action).toBe('role_change'); // Action
      expect(entry!.oldValue).toEqual({
        accountRole: ['student'],
        accountState: 'pending_verification',
      }); // Before payload
      expect(entry!.newValue).toEqual({
        accountRole: 'mentor',
        accountState: 'active',
      }); // After payload
    });

    // Expected Result: "Complete IMMUTABLE audit log entries"
    it('does not allow an existing entry to be altered or removed', async () => {
      const [entry] = await service.listByTarget('user', target);
      expect(entry).toBeDefined();

      await expect(
        prisma.auditLog.updateMany({
          where: { id: entry!.id },
          data: { action: 'approve' },
        }),
      ).rejects.toThrow(/append-only/i);
      await expect(
        prisma.auditLog.deleteMany({ where: { id: entry!.id } }),
      ).rejects.toThrow(/append-only/i);

      const after = await service.listByTarget('user', target);
      expect(after).toHaveLength(1);
      expect(after[0]!.action).toBe('role_change');
    });

    // Test Steps 2: "Search logs by User ID, IP Address, and Action Type"
    it('searches by User ID', async () => {
      const hits = await service.search({ actorId: actorId });
      expect(hits.length).toBeGreaterThan(0);
      expect(hits.every((h) => h.actorId === actorId)).toBe(true);
    });

    it('searches by IP Address', async () => {
      const hits = await service.search({ ipAddress: ip });
      expect(hits.map((h) => h.action)).toEqual(['role_change']);
    });

    it('searches by Action Type', async () => {
      const hits = await service.search({ action: 'role_change' });
      expect(hits.length).toBeGreaterThan(0);
      expect(hits.every((h) => h.action === 'role_change')).toBe(true);
    });

    it('returns an empty list for an action value that was never written', async () => {
      await expect(service.search({ action: 'ROLE_UPDATE' })).resolves.toEqual([]);
    });

    it('searches by target', async () => {
      const hits = await service.search({ entityType: 'user', entityId: target });
      expect(hits).toHaveLength(1);
      expect(hits[0]!.action).toBe('role_change');

      await expect(service.search({ entityType: 'user', entityId: randomUUID() })).resolves.toEqual([]);
    });

    // Test Data: "Date Range: Last 7 days"
    it('searches within a date range', async () => {
      const recent = await service.search({
        from: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000),
        to: new Date(Date.now() + 60 * 1000),
      });
      expect(recent.length).toBeGreaterThan(0);

      const future = await service.search({ from: new Date(Date.now() + 60 * 60 * 1000) });
      expect(future).toEqual([]);

      const upToOnly = await service.search({ to: new Date(Date.now() + 60 * 1000) });
      expect(upToOnly.length).toBeGreaterThan(0);
    });
  });

  describeDb('TC_ADM_002 - User Management actions', () => {
    // Objective: "Verify Admin can approve, reject, suspend, or change roles
    // of user accounts."
    it('records all four admin actions with their before/after payloads', async () => {
      const target = randomUUID();
      const actions = [
        { action: 'approve' as const, oldValue: { accountState: 'pending_verification' }, newValue: { accountState: 'active' } },
        { action: 'reject' as const, oldValue: { accountState: 'pending_verification' }, newValue: { accountState: 'rejected' } },
        { action: 'suspend' as const, oldValue: { accountState: 'active' }, newValue: { accountState: 'suspended' } },
        { action: 'role_change' as const, oldValue: { accountRole: 'student' }, newValue: { accountRole: 'mentor' } },
      ];

      for (const a of actions) {
        await service.logAction({
          actorId: actorId,
          action: a.action,
          entityType: 'user',
          entityId: target,
          oldValue: a.oldValue,
          newValue: a.newValue,
          ipAddress: '198.51.100.7',
        });
      }

      const rows = await service.listByTarget('user', target);
      expect(rows.map((r) => r.action)).toEqual([
        'approve',
        'reject',
        'suspend',
        'role_change',
      ]);
      expect(rows[2]!.newValue).toEqual({ accountState: 'suspended' });
      expect(rows[3]!.newValue).toEqual({ accountRole: 'mentor' });
    });

    // The rest of TC_ADM_002 - "User status changes to 'Active'; approval
    // email sent. Suspended user immediately blocked from logging in." - needs
    // the admin endpoints (M2-3-04) and mail (M2-3-05), which do not exist yet.
    // See the report for what is blocked and on which task.
  });
});

describe('no API mutates audit_log', () => {
  const mutating = /\bauditLog\s*\.\s*(update|updateMany|delete|deleteMany|upsert)\s*\(/;

  function collectTsFiles(dir: string, out: string[] = []): string[] {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === 'generated' || entry.name === 'node_modules') continue;
        collectTsFiles(full, out);
      } else if (entry.name.endsWith('.ts') && !entry.name.endsWith('.spec.ts')) {
        out.push(full);
      }
    }
    return out;
  }

  it('finds no mutating Prisma call outside tests', () => {
    const offenders: string[] = [];

    for (const dir of ['apps', 'libs']) {
      for (const file of collectTsFiles(path.join(process.cwd(), dir))) {
        const contents = readFileSync(file, 'utf8');
        if (mutating.test(contents)) {
          offenders.push(path.relative(process.cwd(), file));
        }
      }
    }

    expect(offenders).toEqual([]);
  });
});
