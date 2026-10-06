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
import { PrismaModule } from '../prisma/prisma.module';
import { PrismaService } from '../prisma/prisma.service';

const databaseUrl = process.env.DATABASE_URL;
const isCi =
  process.env.CI === 'true' ||
  process.env.GITHUB_ACTIONS === 'true' ||
  process.env.VERCEL === '1';

// "Fail in CI, skip local". A silently-skipped test would satisfy the
// "tests pass" checkbox without proving anything, so CI must never skip.
if (!databaseUrl && isCi) {
  throw new Error(
    'admin_actions tests require DATABASE_URL. These tests prove the ' +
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
  const targetId = randomUUID();

  beforeAll(async () => {
    const module: TestingModule = await Test.createTestingModule({
      imports: [PrismaModule, AuditModule],
    }).compile();

    service = module.get<AuditService>(AuditService);
    prisma = module.get<PrismaService>(PrismaService);

    const actor = await prisma.user.create({
      data: {
        fullName: 'Audit Fixture',
        email: `audit-${randomUUID()}@iihub.test`,
        accountRole: 'student',
      },
    });
    actorId = actor.id;
  }, 60000);

  afterAll(async () => {
    if (!databaseUrl) return;
    // Order matters: the append-only trigger blocks DELETE on admin_actions,
    // and the actor FK is RESTRICT, so the audit rows must go first.
    await prisma.$executeRawUnsafe('TRUNCATE TABLE "admin_actions"');
    await prisma.user.delete({ where: { id: actorId } }).catch(() => undefined);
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
    it('records approve, reject and role_change as 3 rows', async () => {
      await service.logAction({
        actorUserId: actorId,
        action: 'approve',
        targetType: 'institution',
        targetId,
        newValue: { verificationStatus: 'verified' },
        ip: '127.0.0.1',
      });
      await service.logAction({
        actorUserId: actorId,
        action: 'reject',
        targetType: 'institution',
        targetId,
        oldValue: { verificationStatus: 'pending' },
        newValue: { verificationStatus: 'rejected' },
      });
      await service.logAction({
        actorUserId: actorId,
        action: 'role_change',
        targetType: 'user',
        targetId,
        oldValue: { accountRole: 'student' },
        newValue: { accountRole: 'mentor' },
      });

      const total = await prisma.adminAction.count({
        where: { actorUserId: actorId },
      });
      expect(total).toBe(3);

      const rows = await prisma.adminAction.findMany({
        where: { actorUserId: actorId },
        orderBy: { createdAt: 'asc' },
      });
      expect(rows.map((r) => r.action)).toEqual([
        'approve',
        'reject',
        'role_change',
      ]);

      // jsonb columns survive the round trip.
      expect(rows[1]!.oldValue).toEqual({ verificationStatus: 'pending' });
      expect(rows[1]!.newValue).toEqual({ verificationStatus: 'rejected' });
      expect(rows[0]!.ip).toBe('127.0.0.1');
      expect(rows[0]!.createdAt).toBeInstanceOf(Date);
    });

    it('reads back by target', async () => {
      const byTarget = await service.listByTarget('institution', targetId);
      expect(byTarget.map((r) => r.action)).toEqual(['approve', 'reject']);

      const byActorTarget = await service.listByTarget('user', targetId);
      expect(byActorTarget.map((r) => r.action)).toEqual(['role_change']);
    });

    it('rejects UPDATE', async () => {
      const [row] = await service.listByTarget('institution', targetId);
      expect(row).toBeDefined();

      await expect(
        prisma.adminAction.updateMany({
          where: { id: row!.id },
          data: { action: 'suspend' },
        }),
      ).rejects.toThrow(/append-only/i);

      // The rejected write left nothing behind.
      const after = await service.listByTarget('institution', targetId);
      expect(after[0]!.action).toBe('approve');
    });

    it('rejects DELETE', async () => {
      const [row] = await service.listByTarget('institution', targetId);
      expect(row).toBeDefined();

      await expect(
        prisma.adminAction.deleteMany({ where: { id: row!.id } }),
      ).rejects.toThrow(/append-only/i);

      const still = await service.listByTarget('institution', targetId);
      expect(still).toHaveLength(2);
    });

    it('still rejects a raw SQL DELETE', async () => {
      await expect(
        prisma.$executeRaw`DELETE FROM "admin_actions" WHERE "actor_user_id" = ${actorId}`,
      ).rejects.toThrow(/append-only/i);

      const total = await prisma.adminAction.count({
        where: { actorUserId: actorId },
      });
      expect(total).toBe(3);
    });
  });
});

describe('no API mutates admin_actions', () => {
  const mutating = /\badminAction\s*\.\s*(update|updateMany|delete|deleteMany|upsert)\s*\(/;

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
    const srcDir = path.join(process.cwd(), 'src');
    const offenders: string[] = [];

    for (const file of collectTsFiles(srcDir)) {
      const contents = readFileSync(file, 'utf8');
      if (mutating.test(contents)) {
        offenders.push(path.relative(srcDir, file));
      }
    }

    expect(offenders).toEqual([]);
  });
});
