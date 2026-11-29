import 'dotenv/config';

import { randomUUID } from 'node:crypto';

import { BadRequestException, ConflictException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';

import { AuditService } from '../../../../libs/audit/audit.service';
import { PrismaModule } from '../../../../libs/database/postgres/prisma.module';
import { PrismaService } from '../../../../libs/database/postgres/prisma.service';
import { RbacService } from '../../../identity-service/auth/rbac/rbac.service';
import { LIFECYCLE_STATUSES, PROJECT_STAGES_BY_TYPE } from '../../../feed-service/posts/post-visibility';
import { PostAccessService } from '../attachments/post-access.service';
import { postTypeAllowedFor } from '../post-types';
import { PostsService } from './posts.service';

const databaseUrl = process.env.DATABASE_URL;
const isCi = process.env.CI === 'true' || process.env.GITHUB_ACTIONS === 'true';
if (!databaseUrl && isCi) {
  throw new Error('Phase 1 post tests require DATABASE_URL; skipping them in CI would hide a failure.');
}
const describeDb = databaseUrl ? describe : describe.skip;

/**
 * Phase 1 (lifecycle status, project stage, IP protection, NDA access policy,
 * public preview) through PostsService on the real database: what a save
 * accepts or refuses, what the audit log records, and that a partial edit
 * keeps the other details. The stale-edit refusal itself is covered in
 * posts.service.spec.ts ("refuses a stale edit"); here it is checked once
 * more for an edit that touches only the new fields.
 */
describeDb('PostsService Phase 1 project fields', () => {
  let module: TestingModule;
  let prisma: PrismaService;
  let posts: PostsService;
  const draftIds: string[] = [];

  const newUser = async () => {
    const tag = randomUUID().slice(0, 8);
    const user = await prisma.user.create({
      data: {
        fullName: 'Phase One Tester',
        firstName: 'Phase',
        lastName: 'Tester',
        username: `p1${tag}`,
        email: `phase1-${tag}@iihub.test`,
        consentAt: new Date(),
        accountState: 'active',
      },
    });
    return user.id;
  };

  const draft = async (userId: string, postType: string, details: Record<string, unknown> = {}) => {
    const created = await posts.createDraft(userId, {
      postType,
      title: 'Low-cost soil sensor',
      body: 'A description that is long enough.',
      details,
    });
    draftIds.push(created.id);
    return created;
  };

  const auditRows = (postId: string, action: string) =>
    prisma.auditLog.findMany({ where: { entityId: postId, action } });

  beforeAll(async () => {
    module = await Test.createTestingModule({
      imports: [PrismaModule],
      providers: [PostsService, PostAccessService, RbacService, AuditService],
    }).compile();
    prisma = module.get(PrismaService);
    posts = module.get(PostsService);
  }, 60000);

  afterAll(async () => {
    if (prisma) {
      await prisma.post.deleteMany({ where: { id: { in: draftIds }, status: 'draft' } });
      await module.close();
    }
  });

  describe('lifecycle status and project stage', () => {
    it('saves every supported lifecycle status', async () => {
      const user = await newUser();
      for (const lifecycleStatus of LIFECYCLE_STATUSES) {
        const saved = await draft(user, 'thesis', { lifecycleStatus });
        expect(saved.details).toMatchObject({ lifecycleStatus });
      }
    });

    it('refuses an unknown lifecycle status with 400', async () => {
      const user = await newUser();
      await expect(draft(user, 'thesis', { lifecycleStatus: 'DONE' })).rejects.toBeInstanceOf(BadRequestException);
    });

    it('saves each project type with each of its own stages', async () => {
      const user = await newUser();
      for (const [postType, stages] of Object.entries(PROJECT_STAGES_BY_TYPE)) {
        if (!postTypeAllowedFor(postType, 'individual')) continue;
        for (const projectStage of stages) {
          const saved = await draft(user, postType, { projectStage });
          expect(saved.details).toMatchObject({ projectStage });
        }
      }
    });

    it("refuses another type's stage, on create and on edit", async () => {
      const user = await newUser();
      await expect(draft(user, 'thesis', { projectStage: 'Launched' })).rejects.toBeInstanceOf(BadRequestException);
      const ok = await draft(user, 'thesis', { projectStage: 'Proposal' });
      await expect(
        posts.updateDraft(user, ok.id, { expectedVersion: ok.version, details: { projectStage: 'Beta' } }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('a post without any of the new fields saves and edits as before', async () => {
      const user = await newUser();
      const plain = await draft(user, 'hackathon', { stage: 'idea' });
      const edited = await posts.updateDraft(user, plain.id, { expectedVersion: plain.version, title: 'New title' });
      expect(edited).toMatchObject({ title: 'New title', details: { stage: 'idea' } });
    });
  });

  describe('IP protection and access policy', () => {
    it('refuses an unknown ipProtection or accessPolicy with 400 (RESTRICTED is not offered yet)', async () => {
      const user = await newUser();
      await expect(draft(user, 'thesis', { ipProtection: 'SECRET' })).rejects.toBeInstanceOf(BadRequestException);
      await expect(draft(user, 'thesis', { accessPolicy: 'RESTRICTED' })).rejects.toBeInstanceOf(BadRequestException);
    });

    it('setting ipProtection does not set or change the access policy', async () => {
      const user = await newUser();
      const saved = await draft(user, 'thesis', { ipProtection: 'PATENTED' });
      expect(saved.details).not.toHaveProperty('accessPolicy');
      const edited = await posts.updateDraft(user, saved.id, {
        expectedVersion: saved.version,
        details: { ipProtection: 'TRADE_SECRET' },
      });
      expect(edited.details).not.toHaveProperty('accessPolicy');
    });
  });

  describe('edits: optimistic locking, audit, other details kept', () => {
    it('records an access-policy change once, with the old and new value', async () => {
      const user = await newUser();
      const saved = await draft(user, 'thesis', { accessPolicy: 'PUBLIC' });
      const edited = await posts.updateDraft(user, saved.id, {
        expectedVersion: saved.version,
        details: { accessPolicy: 'NDA_REQUIRED', ipPublicationConsent: '2026-11-27' },
      });
      const rows = await auditRows(saved.id, 'post_access_policy_change');
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        actorId: user,
        oldValue: { accessPolicy: 'PUBLIC' },
        newValue: { accessPolicy: 'NDA_REQUIRED' },
      });
      // Saving the same value again is not a change.
      await posts.updateDraft(user, saved.id, { expectedVersion: edited.version, details: { accessPolicy: 'NDA_REQUIRED' } });
      expect(await auditRows(saved.id, 'post_access_policy_change')).toHaveLength(1);
    });

    it('records a lifecycle change once, with the old and new value', async () => {
      const user = await newUser();
      const saved = await draft(user, 'thesis', { lifecycleStatus: 'IN_PROGRESS' });
      await posts.updateDraft(user, saved.id, { expectedVersion: saved.version, details: { lifecycleStatus: 'ON_HOLD' } });
      const rows = await auditRows(saved.id, 'post_lifecycle_change');
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        oldValue: { lifecycleStatus: 'IN_PROGRESS' },
        newValue: { lifecycleStatus: 'ON_HOLD' },
      });
    });

    it('a stale edit of the new fields is refused and changes nothing, audit included', async () => {
      const user = await newUser();
      const saved = await draft(user, 'thesis', { lifecycleStatus: 'IN_PROGRESS' });
      await posts.updateDraft(user, saved.id, { expectedVersion: saved.version, title: 'Tab one' });
      await expect(
        posts.updateDraft(user, saved.id, { expectedVersion: saved.version, details: { lifecycleStatus: 'CANCELLED' } }),
      ).rejects.toBeInstanceOf(ConflictException);
      const now = await posts.getPost(user, saved.id);
      expect(now.details).toMatchObject({ lifecycleStatus: 'IN_PROGRESS' });
      expect(await auditRows(saved.id, 'post_lifecycle_change')).toHaveLength(0);
    });

    it('an edit of one new field keeps the other details', async () => {
      const user = await newUser();
      const saved = await draft(user, 'thesis', {
        stage: 'Research',
        tags: ['agritech'],
        lifecycleStatus: 'IN_PROGRESS',
        projectStage: 'Research',
        ipProtection: 'PATENT_PENDING',
      });
      const edited = await posts.updateDraft(user, saved.id, {
        expectedVersion: saved.version,
        details: { lifecycleStatus: 'COMPLETED' },
      });
      expect(edited.details).toMatchObject({
        stage: 'Research',
        tags: ['agritech'],
        lifecycleStatus: 'COMPLETED',
        projectStage: 'Research',
        ipProtection: 'PATENT_PENDING',
      });
    });
  });

  describe('public preview designation', () => {
    it('refuses a designated id that is not an attachment id', async () => {
      const user = await newUser();
      await expect(draft(user, 'thesis', { publicPreviewAttachmentId: 'not-an-id' })).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it('can be cleared with an empty value', async () => {
      const user = await newUser();
      const saved = await draft(user, 'thesis');
      const edited = await posts.updateDraft(user, saved.id, {
        expectedVersion: saved.version,
        details: { publicPreviewAttachmentId: '' },
      });
      expect(edited.details).toMatchObject({ publicPreviewAttachmentId: '' });
    });

    const addAttachment = (postId: string, uploadedBy: string, over: { contentType?: string; scanStatus?: string } = {}) =>
      prisma.postAttachment.create({
        data: {
          postId,
          uploadedBy,
          storageRef: `phase1/${randomUUID()}`,
          fileName: 'preview.png',
          contentType: over.contentType ?? 'image/png',
          sizeBytes: 1000,
          scanStatus: over.scanStatus ?? 'clean',
        },
      });

    it('a new post cannot designate a preview: it has no attachments yet', async () => {
      const user = await newUser();
      await expect(draft(user, 'thesis', { publicPreviewAttachmentId: randomUUID() })).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it("refuses another post's attachment, a non-image and an unscanned or infected file with 400", async () => {
      const user = await newUser();
      const saved = await draft(user, 'thesis');
      const other = await draft(user, 'thesis');
      const refused = [
        await addAttachment(other.id, user),
        await addAttachment(saved.id, user, { contentType: 'application/pdf' }),
        await addAttachment(saved.id, user, { scanStatus: 'pending' }),
        await addAttachment(saved.id, user, { scanStatus: 'infected' }),
      ];
      for (const file of refused) {
        await expect(
          posts.updateDraft(user, saved.id, { expectedVersion: saved.version, details: { publicPreviewAttachmentId: file.id } }),
        ).rejects.toBeInstanceOf(BadRequestException);
      }
      // Nothing was saved by the refused edits.
      expect((await posts.getPost(user, saved.id)).details).not.toHaveProperty('publicPreviewAttachmentId');
    });

    it('saves a clean image of the same post as the preview', async () => {
      const user = await newUser();
      const saved = await draft(user, 'thesis');
      const image = await addAttachment(saved.id, user);
      const edited = await posts.updateDraft(user, saved.id, {
        expectedVersion: saved.version,
        details: { publicPreviewAttachmentId: image.id },
      });
      expect(edited.details).toMatchObject({ publicPreviewAttachmentId: image.id });
    });
  });
});
