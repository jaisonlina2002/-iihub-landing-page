// Loaded first so a local DATABASE_URL / REDIS_HOST is visible to the gate.
import 'dotenv/config';

import { createHash, randomUUID } from 'node:crypto';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Readable } from 'node:stream';

import { jest } from '@jest/globals';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import type Redis from 'ioredis';

import { EXE, MIME, PDF, PNG, SHELL_SCRIPT } from '../../../../test/support/attachment-fixtures';
import { describeWithDatabaseAndRedis } from '../../../../test/support/integration-gates';
import { AuditModule } from '../../../../libs/audit/audit.module';
import { SessionService } from '../../../identity-service/auth/session/session.service';
import { AuthModule } from '../../../identity-service/auth/auth.module';
import { PrismaModule } from '../../../../libs/database/postgres/prisma.module';
import { PrismaService } from '../../../../libs/database/postgres/prisma.service';
import { RedisModule } from '../../../../libs/cache/redis.module';
import { REDIS_CLIENT } from '../../../../libs/cache/redis.constants';
import { RATE_LIMITS } from '../../../../libs/rate-limit/rate-limit.constants';
import { MALWARE_SCANNER, type ScanVerdict } from '../../../../libs/storage/malware-scanner';
import { OBJECT_STORAGE, type ObjectStorage } from '../../../../libs/storage/object-storage';
import { PostModule } from '../post.module';
import { ATTACHMENT_MESSAGES, ATTACHMENT_UPLOAD } from './attachment-policy';
import { POST_NOT_FOUND } from './post-access.service';
import { ATTACHMENT_ERRORS, PostAttachmentsService } from './post-attachments.service';
import { AttachmentScanService, SCANNED_RETENTION_DAYS } from './attachment-scan.service';

const describeStack = describeWithDatabaseAndRedis('Post attachments');

/**
 * M2-5-PST-03 end to end over HTTP: real controller, session guard, multer,
 * validation, Postgres and the local storage adapter (in a temp directory).
 * Only the malware scanner is a test double, so each verdict can be chosen.
 */
describeStack('Post attachments (HTTP)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let storage: ObjectStorage;
  let root: string;

  let verdict: ScanVerdict | Error = 'unavailable';
  const scanner = {
    scan: jest.fn(async (content: Readable) => {
      content.destroy();
      if (verdict instanceof Error) throw verdict;
      return verdict;
    }),
  };

  const suffix = randomUUID().replace(/-/g, '').slice(0, 10);
  const userIds: string[] = [];
  const postIds: string[] = [];
  let ownerToken = '';
  let strangerToken = '';
  let ownerPost = '';
  let ownerSecondPost = '';
  let strangerPost = '';

  const as = (token: string) => ({
    upload: (postId: string, content: Buffer, filename: string, contentType: string) =>
      request(app.getHttpServer())
        .post(`/api/posts/${postId}/attachments`)
        .set('Authorization', `Bearer ${token}`)
        .attach(ATTACHMENT_UPLOAD.FIELD, content, { filename, contentType }),
    get: (url: string) =>
      request(app.getHttpServer()).get(url).set('Authorization', `Bearer ${token}`),
    delete: (url: string) =>
      request(app.getHttpServer()).delete(url).set('Authorization', `Bearer ${token}`),
  });

  const uploadPdf = (token = ownerToken, postId = ownerPost, name = 'blueprint.pdf') =>
    as(token).upload(postId, PDF, name, MIME.pdf);

  // Unscanned files wait in system/ingest/; infected ones go to the infected
  // hold in system/infected/ (kept 60 days as evidence). Both owner-only, never served.
  const AREA_DIRS: Record<string, string> = {
    incoming: 'system/ingest/incoming',
    quarantine: 'system/ingest/documents',
    infected: 'system/infected/post-documents',
  };
  const filesIn = async (area: string) => readdir(path.join(root, ...(AREA_DIRS[area] ?? area).split('/')));
  const rowsFor = (postId: string) => prisma.postAttachment.count({ where: { postId } });
  /** What the async worker does every 2 seconds: scan every due file now. */
  // Only this suite's posts: other suites run in parallel on the same database.
  const scanNow = () => app.get(AttachmentScanService).scanDue(500, postIds);
  const statusOf = async (id: string) =>
    (await prisma.postAttachment.findUniqueOrThrow({ where: { id } })).scanStatus;

  const makeUser = async (
    tag: string,
    accountType: 'individual' | 'organization' | 'institution' = 'individual',
    accountState = 'active',
  ) => {
    const user = await prisma.user.create({
      data: {
        fullName: `Attach ${tag}`,
        firstName: 'Attach',
        username: `att${tag}${suffix}`,
        email: `attach-${tag}-${suffix}@iihub.test`,
        consentAt: new Date(),
        accountType,
        accountState,
        emailVerified: true,
      },
    });
    userIds.push(user.id);
    return user.id;
  };

  const makePost = async (
    accountId: string,
    accountType: 'individual' | 'organization' | 'institution' = 'individual',
    authorId = accountId,
  ) => {
    const post = await prisma.post.create({
      data: {
        accountType,
        accountId,
        authorId,
        postType: 'ug_stem_project',
      },
    });
    postIds.push(post.id);
    return post.id;
  };

  beforeAll(async () => {
    process.env.JWT_SECRET ||= 'post-attachments-spec-secret';
    root = await mkdtemp(path.join(tmpdir(), 'iihub-attachments-'));
    process.env.POST_ATTACHMENTS_DIR = root;

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        PrismaModule,
        AuditModule,
        RedisModule,
        AuthModule,
        PostModule,
      ],
    })
      .overrideProvider(MALWARE_SCANNER)
      .useValue(scanner)
      .compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    await app.init();

    prisma = app.get(PrismaService);
    storage = app.get(OBJECT_STORAGE);
    const sessions = app.get(SessionService);

    const owner = await makeUser('o');
    const stranger = await makeUser('s');
    ownerToken = (await sessions.createSession(owner)).accessToken;
    strangerToken = (await sessions.createSession(stranger)).accessToken;
    ownerPost = await makePost(owner);
    ownerSecondPost = await makePost(owner);
    strangerPost = await makePost(stranger);
  }, 60_000);

  // The per-person upload limit (20 a minute) is real here, and this suite
  // uploads far more than that as the same people, so each test starts with
  // fresh counters - the same pattern the login and sign-up suites use.
  const clearUploadLimits = async () => {
    const redis = app.get<Redis>(REDIS_CLIENT);
    const keys = userIds.flatMap((id) => [`rate:upload:${id}`, `rate:upload-day:${id}`]);
    if (keys.length > 0) await redis.del(...keys);
  };

  beforeEach(async () => {
    verdict = 'unavailable';
    jest.restoreAllMocks();
    await clearUploadLimits();
  });

  describe('upload rate limit', () => {
    it('refuses an upload over the per-person limit with 429 and Retry-After, before the file is written', async () => {
      const redis = app.get<Redis>(REDIS_CLIENT);
      const owner = (await prisma.post.findUniqueOrThrow({ where: { id: ownerPost } })).accountId;
      await redis.set(`rate:upload:${owner}`, String(RATE_LIMITS.UPLOAD.maxAttempts), 'EX', 60);
      const filesBefore = await filesIn('incoming').catch(() => [] as string[]);
      const rowsBefore = await rowsFor(ownerPost);

      const res = await uploadPdf().expect(429);

      expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
      expect(await filesIn('incoming').catch(() => [] as string[])).toEqual(filesBefore);
      expect(await rowsFor(ownerPost)).toBe(rowsBefore);
    });

    it('counts per person: one person at the limit does not block another', async () => {
      const redis = app.get<Redis>(REDIS_CLIENT);
      const owner = (await prisma.post.findUniqueOrThrow({ where: { id: ownerPost } })).accountId;
      await redis.set(`rate:upload:${owner}`, String(RATE_LIMITS.UPLOAD.maxAttempts), 'EX', 60);
      verdict = 'clean';
      await uploadPdf(strangerToken, strangerPost).expect(201);
    });
  });

  // Organisation / institution fixtures, removed in afterAll.
  const orgIds: string[] = [];
  const institutionIds: string[] = [];

  afterAll(async () => {
    // post_attachments cascade with their post.
    await prisma.post.deleteMany({ where: { id: { in: postIds } } });
    await prisma.orgMember.deleteMany({ where: { orgId: { in: orgIds } } });
    await prisma.institutionMember.deleteMany({ where: { institutionId: { in: institutionIds } } });
    await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
    await prisma.institution.deleteMany({ where: { institutionId: { in: institutionIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await app.close();
    await rm(root, { recursive: true, force: true });
    delete process.env.POST_ATTACHMENTS_DIR;
  });

  describe('upload', () => {
    it('stores a valid file for the owner, pending its scan, with safe metadata only', async () => {
      const res = await uploadPdf().expect(201);

      expect(res.body).toEqual({
        attachment: {
          id: expect.any(String),
          postId: ownerPost,
          fileName: 'blueprint.pdf',
          contentType: 'application/pdf',
          sizeBytes: PDF.length,
          uploadedAt: expect.any(String),
          scanStatus: 'pending',
          // A new file is open to every reader until its owner says otherwise.
          access: 'open',
        },
      });

      const row = await prisma.postAttachment.findUniqueOrThrow({
        where: { id: res.body.attachment.id },
      });
      expect(row).toMatchObject({ postId: ownerPost, uploadedBy: userIds[0] });
      // Opaque key, not the file name; never echoed to the client.
      expect(row.storageRef).toMatch(/^[0-9a-f-]{36}$/);
      expect(JSON.stringify(res.body)).not.toContain(row.storageRef);
      expect(JSON.stringify(res.body)).not.toContain(root);
      // In quarantine, and the temporary upload is gone.
      expect(await filesIn('quarantine')).toContain(row.storageRef);
      expect(await filesIn('incoming')).toEqual([]);
    });

    it('refuses an unauthenticated upload before reading the body', async () => {
      await request(app.getHttpServer())
        .post(`/api/posts/${ownerPost}/attachments`)
        .attach(ATTACHMENT_UPLOAD.FIELD, PDF, { filename: 'a.pdf', contentType: MIME.pdf })
        .expect(401);
      expect(await filesIn('incoming')).toEqual([]);
    });

    it('refuses an upload to someone else’s post with the same 404 as a missing post', async () => {
      const before = await rowsFor(ownerPost);
      const quarantined = (await filesIn('quarantine')).length;

      const res = await uploadPdf(strangerToken, ownerPost).expect(404);

      expect(res.body.message).toBe(POST_NOT_FOUND);
      expect(await rowsFor(ownerPost)).toBe(before);
      expect(await filesIn('quarantine')).toHaveLength(quarantined);
      expect(await filesIn('incoming')).toEqual([]);
    });

    it('refuses a post that does not exist or was deleted', async () => {
      await uploadPdf(ownerToken, randomUUID()).expect(404);

      const deleted = await makePost(userIds[0]);
      await prisma.post.update({ where: { id: deleted }, data: { deletedAt: new Date() } });
      await uploadPdf(ownerToken, deleted).expect(404);
    });

    it('rejects a malformed post id and still removes the temporary upload', async () => {
      await uploadPdf(ownerToken, 'not-a-uuid').expect(400);
      expect(await filesIn('incoming')).toEqual([]);
    });

    it.each([
      ['an executable', EXE, 'setup.exe', 'application/x-msdownload', ATTACHMENT_MESSAGES.UNSUPPORTED],
      ['a shell script', SHELL_SCRIPT, 'script.sh', 'application/x-sh', ATTACHMENT_MESSAGES.UNSUPPORTED],
      ['a wrong declared type', PDF, 'blueprint.pdf', 'image/png', ATTACHMENT_MESSAGES.UNSUPPORTED],
      ['an .exe renamed to .pdf', EXE, 'blueprint.pdf', MIME.pdf, ATTACHMENT_MESSAGES.CONTENT_MISMATCH],
      ['a PNG named .pdf', PNG, 'blueprint.pdf', MIME.pdf, ATTACHMENT_MESSAGES.CONTENT_MISMATCH],
      ['an empty file', Buffer.alloc(0), 'blueprint.pdf', MIME.pdf, ATTACHMENT_MESSAGES.EMPTY],
    ])('rejects %s with 400 and stores nothing', async (_label, content, name, type, message) => {
      const before = await rowsFor(ownerPost);
      const quarantined = (await filesIn('quarantine')).length;

      const res = await as(ownerToken).upload(ownerPost, content, name, type).expect(400);

      expect(res.body.message).toBe(message);
      expect(await rowsFor(ownerPost)).toBe(before);
      expect(await filesIn('quarantine')).toHaveLength(quarantined);
      expect(await filesIn('incoming')).toEqual([]);
    });

    it('rejects a request with no file', async () => {
      const res = await request(app.getHttpServer())
        .post(`/api/posts/${ownerPost}/attachments`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(400);
      expect(res.body.message).toBe(ATTACHMENT_MESSAGES.MISSING);
    });

    it('rejects a request with an extra form field (exactly one part allowed)', async () => {
      await request(app.getHttpServer())
        .post(`/api/posts/${ownerPost}/attachments`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .field('accountId', randomUUID())
        .attach(ATTACHMENT_UPLOAD.FIELD, PDF, { filename: 'a.pdf', contentType: MIME.pdf })
        .expect(400);
      expect(await filesIn('incoming')).toEqual([]);
    });

    it('rejects a file over 50 MB with 413 and leaves no partial file', async () => {
      const big = Buffer.concat([PDF, Buffer.alloc(ATTACHMENT_UPLOAD.MAX_BYTES)]);

      const res = await as(ownerToken).upload(ownerPost, big, 'huge.pdf', MIME.pdf).expect(413);

      expect(res.body).toEqual({
        statusCode: 413,
        message: ATTACHMENT_MESSAGES.TOO_LARGE,
        error: 'Payload Too Large',
      });
      expect(await filesIn('incoming')).toEqual([]);
    }, 60_000);

    it.each([
      ['../../../etc/passwd.pdf', 'passwd.pdf'],
      ['..\\..\\Windows\\evil.pdf', 'evil.pdf'],
    ])('keeps only a safe display name for %p', async (name, expected) => {
      const res = await uploadPdf(ownerToken, ownerPost, name).expect(201);

      expect(res.body.attachment.fileName).toBe(expected);
      // Every stored object is a server-generated key inside the root.
      for (const file of await filesIn('quarantine')) expect(file).toMatch(/^[0-9a-f-]{36}$/);
    });

    it('does not charge credits: no ledger row is written', async () => {
      const before = await prisma.creditLedger.count({ where: { postId: ownerPost } });
      await uploadPdf().expect(201);
      expect(await prisma.creditLedger.count({ where: { postId: ownerPost } })).toBe(before);
    });
  });

  describe('malware scan gate', () => {
    it('a pending file is open only to its uploader', async () => {
      const { body } = await uploadPdf().expect(201);

      await as(ownerToken)
        .get(`/api/posts/${ownerPost}/attachments/${body.attachment.id}/file`)
        .expect(200);
      await as(strangerToken)
        .get(`/api/posts/${ownerPost}/attachments/${body.attachment.id}/file`)
        .expect(404);
    });

    it('the upload answers at once: the scan never runs inside the request', async () => {
      verdict = 'clean';
      scanner.scan.mockClear();

      const { body } = await uploadPdf().expect(201);

      expect(body.attachment.scanStatus).toBe('pending');
      expect(scanner.scan).not.toHaveBeenCalled();
    });

    it('a scanner error leaves the file pending, open only to its uploader', async () => {
      verdict = new Error('scanner crashed');

      const { body } = await uploadPdf().expect(201);
      await scanNow();

      expect(await statusOf(body.attachment.id)).toBe('pending');
      const row = await prisma.postAttachment.findUniqueOrThrow({ where: { id: body.attachment.id } });
      expect(row.lastScanError).toContain('scanner crashed');
      await as(ownerToken)
        .get(`/api/posts/${ownerPost}/attachments/${body.attachment.id}/file`)
        .expect(200);
      await as(strangerToken)
        .get(`/api/posts/${ownerPost}/attachments/${body.attachment.id}/file`)
        .expect(404);
    });

    it('a stalled file scanned clean later is served and cleared of the old error', async () => {
      verdict = 'clean';
      const { body } = await uploadPdf().expect(201);
      await prisma.postAttachment.update({
        where: { id: body.attachment.id },
        data: {
          scanStatus: 'stalled',
          createdAt: new Date(Date.now() - 4 * 86_400_000),
          lastScanError: 'scanner down',
          lastScanErrorAt: new Date(),
          nextScanAt: new Date(),
        },
      });

      await scanNow();

      expect(await statusOf(body.attachment.id)).toBe('clean');
      const row = await prisma.postAttachment.findUniqueOrThrow({ where: { id: body.attachment.id } });
      expect(row.lastScanError).toBeNull();
      expect(row.lastScanErrorAt).toBeNull();
      await as(ownerToken)
        .get(`/api/posts/${ownerPost}/attachments/${body.attachment.id}/file`)
        .expect(200);
    });

    it('a clean file is downloadable by the owner, privately and byte for byte', async () => {
      verdict = 'clean';
      const { body } = await uploadPdf(ownerToken, ownerPost, 'résumé final.pdf').expect(201);
      await scanNow();
      expect(await statusOf(body.attachment.id)).toBe('clean');

      const res = await as(ownerToken)
        .get(`/api/posts/${ownerPost}/attachments/${body.attachment.id}/file`)
        .buffer(true)
        .parse((response, done) => {
          const chunks: Buffer[] = [];
          response.on('data', (chunk: Buffer) => chunks.push(chunk));
          response.on('end', () => done(null, Buffer.concat(chunks)));
        })
        .expect(200);

      expect(Buffer.compare(res.body as Buffer, PDF)).toBe(0);
      expect(res.headers['content-type']).toBe('application/pdf');
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.headers['cache-control']).toBe('private, no-store');
      expect(res.headers['content-disposition']).toBe(
        `attachment; filename*=UTF-8''${encodeURIComponent('résumé final.pdf')}`,
      );
    });

    it('an infected file is moved aside, never served, hidden from readers, and audited', async () => {
      verdict = 'infected';
      const infectedBefore = (await filesIn('infected')).length;

      const { body } = await uploadPdf().expect(201);
      await scanNow();

      expect(await statusOf(body.attachment.id)).toBe('infected');
      expect(await filesIn('infected')).toHaveLength(infectedBefore + 1);
      const res = await as(ownerToken)
        .get(`/api/posts/${ownerPost}/attachments/${body.attachment.id}/file`)
        .expect(409);
      expect(res.body.message).toBe(ATTACHMENT_ERRORS.INFECTED);
      // The owner sees it (to remove it); readers never do.
      const own = await as(ownerToken).get(`/api/posts/${ownerPost}/attachments`).expect(200);
      expect(own.body.attachments.find((a: { id: string }) => a.id === body.attachment.id).scanStatus).toBe('infected');
      const forReaders = await app.get(PostAttachmentsService).listForFeed(ownerPost);
      expect(forReaders.map((a) => a.id)).not.toContain(body.attachment.id);
      const readersPage = await app.get(PostAttachmentsService).attachmentsFor([ownerPost]);
      expect((readersPage.get(ownerPost) ?? []).map((a) => a.id)).not.toContain(body.attachment.id);
      // The author's own card lists it (metadata only), so they know to replace it.
      const forAuthor = await app.get(PostAttachmentsService).listForFeed(ownerPost, true);
      expect(forAuthor.find((a) => a.id === body.attachment.id)?.scanStatus).toBe('infected');
      const authorsPage = await app.get(PostAttachmentsService).attachmentsFor([ownerPost], [ownerPost]);
      expect((authorsPage.get(ownerPost) ?? []).map((a) => a.id)).toContain(body.attachment.id);
      const audit = await prisma.auditLog.findFirst({ where: { action: 'attachment_infected', entityId: body.attachment.id } });
      expect(audit).not.toBeNull();
      // Evidence: the SHA-256 of the uploaded bytes and a 60-day hold.
      const row = await prisma.postAttachment.findUniqueOrThrow({ where: { id: body.attachment.id } });
      expect(row.sha256).toBe(createHash('sha256').update(PDF).digest('hex'));
      expect(row.sha256Status).toBe('computed');
      expect(row.investigationHold).toBe(false);
      const days = (row.quarantinedUntil!.getTime() - Date.now()) / 86_400_000;
      expect(days).toBeGreaterThan(59);
      expect(days).toBeLessThanOrEqual(60);
    });

    it('a scanner that stays down keeps the file pending and records the reason', async () => {
      verdict = 'unavailable';
      const { body } = await uploadPdf().expect(201);
      await prisma.postAttachment.update({
        where: { id: body.attachment.id },
        data: { scanAttempts: 20, nextScanAt: new Date() },
      });

      await scanNow();

      expect(await statusOf(body.attachment.id)).toBe('pending');
      const row = await prisma.postAttachment.findUniqueOrThrow({ where: { id: body.attachment.id } });
      expect(row.lastScanError).toBeTruthy();
      expect(row.lastScanErrorAt).not.toBeNull();
      const res = await as(ownerToken)
        .get(`/api/posts/${ownerPost}/attachments/${body.attachment.id}/file`)
        .expect(200);
      expect(res.headers['content-disposition']).toContain('attachment');
    });

    it('a file older than three days with the scanner still down becomes stalled, not failed', async () => {
      verdict = 'unavailable';
      const { body } = await uploadPdf().expect(201);
      await prisma.postAttachment.update({
        where: { id: body.attachment.id },
        data: { createdAt: new Date(Date.now() - 4 * 86_400_000), nextScanAt: new Date() },
      });

      await scanNow();

      expect(await statusOf(body.attachment.id)).toBe('stalled');
      const row = await prisma.postAttachment.findUniqueOrThrow({ where: { id: body.attachment.id } });
      expect(row.lastScanError).toBeTruthy();
      await as(ownerToken)
        .get(`/api/posts/${ownerPost}/attachments/${body.attachment.id}/file`)
        .expect(200);
    });

    it('a clean file that cannot be moved stays pending as a storage error, then is cleared on the next run', async () => {
      verdict = 'clean';
      const { body } = await uploadPdf().expect(201);
      const id = body.attachment.id as string;
      const { storageRef } = await prisma.postAttachment.findUniqueOrThrow({ where: { id } });
      const realMove = storage.move.bind(storage);
      const move = jest
        .spyOn(storage, 'move')
        .mockImplementation((key, from, to) =>
          key === storageRef ? Promise.reject(new Error('ENOSPC: no space left on device')) : realMove(key, from, to),
        );
      try {
        await scanNow();
      } finally {
        move.mockRestore();
      }

      // Not failed, not reported as a scanner outage, and the file is still there.
      expect(await statusOf(id)).toBe('pending');
      const row = await prisma.postAttachment.findUniqueOrThrow({ where: { id } });
      expect(row.lastScanError).toMatch(/^storage: ENOSPC/);
      expect(await storage.exists('quarantine', storageRef)).toBe(true);

      await prisma.postAttachment.update({ where: { id }, data: { nextScanAt: new Date() } });
      await scanNow();

      expect(await statusOf(id)).toBe('clean');
      expect((await prisma.postAttachment.findUniqueOrThrow({ where: { id } })).lastScanError).toBeNull();
      expect(await storage.exists('clean', storageRef)).toBe(true);
    });

    it('a waiting file that was lost is marked failed, not left pending', async () => {
      verdict = 'clean';
      const { body } = await uploadPdf().expect(201);
      const { storageRef } = await prisma.postAttachment.findUniqueOrThrow({ where: { id: body.attachment.id } });
      await storage.remove('quarantine', storageRef);

      await scanNow();

      expect(await statusOf(body.attachment.id)).toBe('failed');
    });

    it('infected files are kept 60 days and never while on hold; clean ones are kept', async () => {
      verdict = 'infected';
      const infected = (await uploadPdf().expect(201)).body.attachment.id;
      const held = (await uploadPdf().expect(201)).body.attachment.id;
      await scanNow();
      verdict = 'clean';
      const clean = (await uploadPdf().expect(201)).body.attachment.id;
      await scanNow();
      const ago = (days: number) => new Date(Date.now() - days * 86_400_000);

      // 31 days after the scan: past the old 30-day rule, still inside the 60-day hold.
      await prisma.postAttachment.updateMany({
        where: { id: { in: [infected, held, clean] } },
        data: { scannedAt: ago(SCANNED_RETENTION_DAYS + 1) },
      });
      await app.get(AttachmentScanService).purgeExpired();
      expect(await statusOf(infected)).toBe('infected');

      // The hold has passed; one row is under investigation.
      await prisma.postAttachment.updateMany({ where: { id: { in: [infected, held] } }, data: { quarantinedUntil: ago(1) } });
      await prisma.postAttachment.update({ where: { id: held }, data: { investigationHold: true } });
      const { storageRef } = await prisma.postAttachment.findUniqueOrThrow({ where: { id: infected } });

      await app.get(AttachmentScanService).purgeExpired();

      expect(await prisma.postAttachment.findUnique({ where: { id: infected } })).toBeNull();
      expect(await filesIn('infected')).not.toContain(storageRef);
      expect(await statusOf(held)).toBe('infected');
      expect(await statusOf(clean)).toBe('clean');
    });
  });

  describe('access by other accounts', () => {
    let attachmentId = '';

    beforeAll(async () => {
      verdict = 'clean';
      attachmentId = (await uploadPdf().expect(201)).body.attachment.id;
      await scanNow();
    });

    it.each([
      ['list', () => as(strangerToken).get(`/api/posts/${ownerPost}/attachments`)],
      ['download', () => as(strangerToken).get(`/api/posts/${ownerPost}/attachments/${attachmentId}/file`)],
      ['delete', () => as(strangerToken).delete(`/api/posts/${ownerPost}/attachments/${attachmentId}`)],
    ])('a stranger cannot %s a clean attachment', async (_label, call) => {
      const res = await call().expect(404);
      expect(res.body.message).toBe(POST_NOT_FOUND);
    });

    it('a stranger cannot reach it through their own post either', async () => {
      const res = await as(strangerToken)
        .get(`/api/posts/${strangerPost}/attachments/${attachmentId}/file`)
        .expect(404);
      expect(res.body.message).toBe(ATTACHMENT_ERRORS.NOT_FOUND);
    });

    it('the owner cannot reach it through a different post of theirs', async () => {
      await as(ownerToken)
        .get(`/api/posts/${ownerSecondPost}/attachments/${attachmentId}/file`)
        .expect(404);
    });

    it('a guessed attachment id is not found', async () => {
      await as(ownerToken)
        .get(`/api/posts/${ownerPost}/attachments/${randomUUID()}/file`)
        .expect(404);
    });

    it('an unauthenticated download is refused', async () => {
      await request(app.getHttpServer())
        .get(`/api/posts/${ownerPost}/attachments/${attachmentId}/file`)
        .expect(401);
    });
  });

  describe('list and delete', () => {
    it('lists the post’s attachments with their scan status', async () => {
      const post = await makePost(userIds[0]);
      verdict = 'clean';
      const clean = (await uploadPdf(ownerToken, post, 'one.pdf').expect(201)).body.attachment;
      await scanNow();
      verdict = 'unavailable';
      const pending = (await uploadPdf(ownerToken, post, 'two.pdf').expect(201)).body.attachment;

      const res = await as(ownerToken).get(`/api/posts/${post}/attachments`).expect(200);

      expect(res.body.attachments.map((a: { id: string; scanStatus: string }) => [a.id, a.scanStatus])).toEqual([
        [clean.id, 'clean'],
        [pending.id, 'pending'],
      ]);
    });

    it('the owner deletes an attachment: record and file are gone', async () => {
      verdict = 'clean';
      const { body } = await uploadPdf().expect(201);
      const { storageRef } = await prisma.postAttachment.findUniqueOrThrow({
        where: { id: body.attachment.id },
      });

      await as(ownerToken).delete(`/api/posts/${ownerPost}/attachments/${body.attachment.id}`).expect(204);

      expect(await prisma.postAttachment.findUnique({ where: { id: body.attachment.id } })).toBeNull();
      expect(await storage.exists('clean', storageRef)).toBe(false);
      await as(ownerToken)
        .get(`/api/posts/${ownerPost}/attachments/${body.attachment.id}/file`)
        .expect(404);
    });
  });

  describe('organisation and institution posts (real membership rows)', () => {
    let sessions: SessionService;
    const tokenFor = async (userId: string) =>
      (await sessions.createSession(userId)).accessToken;

    const makeOrg = async (tag: string, deleted = false) => {
      const org = await prisma.organization.create({
        data: {
          legalName: `Attach Org ${tag}`,
          domain: `att-${tag}-${suffix}.example`,
          orgType: 'startup',
          status: 'approved',
          deletedAt: deleted ? new Date() : null,
        },
      });
      orgIds.push(org.id);
      return org.id;
    };

    const adminOf = (orgId: string, userId: string, status = 'active') =>
      prisma.orgMember.create({ data: { orgId, userId, role: 'admin', status } });

    let twoOrgAdmin = '';
    let orgA = '';
    let orgB = '';
    let institution = '';
    let institutionAdmin = '';

    beforeAll(async () => {
      sessions = app.get(SessionService);
      orgA = await makeOrg('a');
      orgB = await makeOrg('b');
      twoOrgAdmin = await makeUser('two', 'organization');
      await adminOf(orgA, twoOrgAdmin);
      await adminOf(orgB, twoOrgAdmin);

      const inst = await prisma.institution.create({
        data: { name: `Attach College ${suffix}`, type: 'college', status: 'approved' },
      });
      institution = inst.institutionId;
      institutionIds.push(institution);
      institutionAdmin = await makeUser('inst', 'institution');
      await prisma.institutionMember.create({
        data: { institutionId: institution, userId: institutionAdmin, role: 'admin', status: 'active' },
      });
    });

    it('an admin of two organisations can manage the posts of both', async () => {
      const token = await tokenFor(twoOrgAdmin);
      await uploadPdf(token, await makePost(orgA, 'organization', twoOrgAdmin)).expect(201);
      await uploadPdf(token, await makePost(orgB, 'organization', twoOrgAdmin)).expect(201);
    });

    it('a removed or invited member is refused', async () => {
      const org = await makeOrg('removed');
      const post = await makePost(org, 'organization', twoOrgAdmin);
      for (const status of ['removed', 'invited']) {
        const member = await makeUser(`m${status}`, 'organization');
        await adminOf(org, member, status);
        await uploadPdf(await tokenFor(member), post).expect(404);
      }
    });

    it('an admin whose account is pending approval is refused', async () => {
      const org = await makeOrg('pending');
      const pending = await makeUser('pend', 'organization', 'pending_approval');
      await adminOf(org, pending);
      await uploadPdf(await tokenFor(pending), await makePost(org, 'organization', pending)).expect(404);
    });

    it('the admin of a deleted organisation is refused', async () => {
      const org = await makeOrg('gone', true);
      const admin = await makeUser('gone', 'organization');
      await adminOf(org, admin);
      await uploadPdf(await tokenFor(admin), await makePost(org, 'organization', admin)).expect(404);
    });

    it('institution posts: their admin is allowed, an organisation admin is not', async () => {
      const post = await makePost(institution, 'institution', institutionAdmin);
      await uploadPdf(await tokenFor(institutionAdmin), post).expect(201);
      await uploadPdf(await tokenFor(twoOrgAdmin), post).expect(404);
    });

    it('an individual user cannot manage an organisation post', async () => {
      await uploadPdf(ownerToken, await makePost(orgA, 'organization', twoOrgAdmin)).expect(404);
    });
  });

  describe('failures', () => {
    it('a record whose file has vanished is reported, not served', async () => {
      verdict = 'clean';
      const { body } = await uploadPdf().expect(201);
      await scanNow();
      const { storageRef } = await prisma.postAttachment.findUniqueOrThrow({
        where: { id: body.attachment.id },
      });
      await storage.remove('clean', storageRef);

      const res = await as(ownerToken)
        .get(`/api/posts/${ownerPost}/attachments/${body.attachment.id}/file`)
        .expect(404);
      expect(res.body.message).toBe(ATTACHMENT_ERRORS.FILE_MISSING);

      // Listing reads the stored status (no storage call per file); the
      // download is where a vanished file is found and reported.
      const list = await as(ownerToken).get(`/api/posts/${ownerPost}/attachments`).expect(200);
      const entry = list.body.attachments.find((a: { id: string }) => a.id === body.attachment.id);
      expect(entry.scanStatus).toBe('clean');
    });

    it('two simultaneous deletes: one 204, the other 404 - never a 500', async () => {
      const { body } = await uploadPdf().expect(201);
      const url = `/api/posts/${ownerPost}/attachments/${body.attachment.id}`;

      const statuses = (
        await Promise.all([as(ownerToken).delete(url), as(ownerToken).delete(url)])
      ).map((res) => res.status);

      expect(statuses.sort()).toEqual([204, 404]);
    });

    it('a file sent under another field name is refused and leaves nothing behind', async () => {
      await request(app.getHttpServer())
        .post(`/api/posts/${ownerPost}/attachments`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .attach('document', PDF, { filename: 'a.pdf', contentType: MIME.pdf })
        .expect(400);
      expect(await filesIn('incoming')).toEqual([]);
    });

    it('storage failure -> 503 and no record', async () => {
      jest.spyOn(storage, 'put').mockRejectedValueOnce(new Error('ENOSPC: no space left on device'));
      const before = await rowsFor(ownerPost);

      const res = await uploadPdf().expect(503);

      expect(res.body.message).toBe(ATTACHMENT_ERRORS.STORAGE_UNAVAILABLE);
      expect(JSON.stringify(res.body)).not.toContain('ENOSPC');
      expect(await rowsFor(ownerPost)).toBe(before);
      expect(await filesIn('incoming')).toEqual([]);
    });

    it('database failure after the file was stored -> 500 and the file is removed again', async () => {
      const quarantined = new Set(await filesIn('quarantine'));
      jest
        .spyOn(prisma.postAttachment, 'create')
        .mockRejectedValueOnce(new Error('connection terminated') as never);

      const res = await uploadPdf().expect(500);

      expect(res.body.message).toBe(ATTACHMENT_ERRORS.SAVE_FAILED);
      expect(JSON.stringify(res.body)).not.toContain('connection terminated');
      // No new object left behind by the failed request.
      expect((await filesIn('quarantine')).filter((f) => !quarantined.has(f))).toEqual([]);
      expect(await filesIn('incoming')).toEqual([]);
    });
  });
});
