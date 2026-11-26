import { describe, expect, it, jest, beforeEach } from '@jest/globals';
import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';

import { APPLICATIONS_MESSAGES, LIST_MAX } from './applications.constants';
import { ApplicationsService } from './applications.service';

type Fn = (...args: any[]) => any;
const fn = () => jest.fn<Fn>();

const IND_USER = 'ind-user';
const ORG_ADMIN = 'org-admin';
const INST_ADMIN = 'inst-admin';
const ORG = { id: 'org-1', legalName: 'Acme Labs', deletedAt: null };
const INST = { institutionId: 'inst-1', name: 'City College', deletedAt: null };
const POST = {
  id: 'post-1',
  title: 'Embedded Systems Intern',
  postType: 'internship_opening',
  accountType: 'organization',
  accountId: 'org-1',
  details: {},
};
const uniqueViolation = () =>
  Object.assign(new Error('Unique constraint failed'), { code: 'P2002' });

describe('ApplicationsService', () => {
  const user = fn();
  const orgMember = fn();
  const institutionMember = fn();
  const organization = { findMany: fn() };
  const institution = { findMany: fn() };
  const post = fn();
  const postApplication = {
    findUnique: fn(),
    findMany: fn(),
    findFirst: fn(),
    create: fn(),
    update: fn(),
  };
  const userResume = { findUnique: fn(), findMany: fn() };
  const audit = { logAction: fn() };
  const notifications = { write: fn(), eventIdFor: (...parts: string[]) => parts.join('|') };

  const prisma = { user: { findFirst: user }, orgMember: { findFirst: orgMember }, institutionMember: { findFirst: institutionMember, findMany: jest.fn(async () => []) }, institutionAssociation: { findMany: jest.fn(async () => []) }, organization, institution, post: { findFirst: post }, postApplication, userResume };
  const service = new ApplicationsService(prisma as any, audit as any, notifications as any);

  beforeEach(() => {
    jest.clearAllMocks();
    user.mockImplementation(async ({ where }: { where: { id: string } }) => {
      if (where.id === IND_USER) return { accountType: 'individual', accountState: 'active' };
      if (where.id === ORG_ADMIN) return { accountType: 'organization', accountState: 'active' };
      if (where.id === INST_ADMIN) return { accountType: 'institution', accountState: 'active' };
      return null;
    });
    orgMember.mockResolvedValue({ org: ORG });
    institutionMember.mockResolvedValue({ institution: INST });
    organization.findMany.mockResolvedValue([{ id: ORG.id, legalName: ORG.legalName }]);
    institution.findMany.mockResolvedValue([{ institutionId: INST.institutionId, name: INST.name }]);
    postApplication.findUnique.mockResolvedValue(null);
    postApplication.findMany.mockResolvedValue([]);
    postApplication.findFirst.mockResolvedValue(null);
    postApplication.create.mockResolvedValue({ id: 'app-1' });
    post.mockResolvedValue(POST);
    userResume.findUnique.mockResolvedValue({ userId: IND_USER, content: Buffer.from('resume'), contentType: 'application/pdf', fileName: 'asha.pdf', sizeBytes: 100, uploadedAt: new Date('2026-11-01T00:00:00.000Z') });
    userResume.findMany.mockResolvedValue([{ userId: IND_USER }]);
    audit.logAction.mockResolvedValue(undefined);
    notifications.write.mockResolvedValue({ id: 'notif-1' });
  });

  describe('state', () => {
    it('is applicable for an individual on an entity post with a resume', async () => {
      const state = await service.state(IND_USER, 'individual', 'post-1');
      expect(state).toEqual({ applicable: true, applied: false, status: null, closed: false, hasResume: true });
    });

    it('is not applicable for an individual post', async () => {
      post.mockResolvedValue({ ...POST, accountType: 'individual', accountId: IND_USER });
      const state = await service.state(IND_USER, 'individual', 'post-1');
      expect(state.applicable).toBe(false);
    });

    it('is closed once applyBy has passed', async () => {
      post.mockResolvedValue({ ...POST, details: { applyBy: '2026-11-01' } });
      const state = await service.state(IND_USER, 'individual', 'post-1');
      expect(state.closed).toBe(true);
    });

    it('is not closed on the applyBy day itself', async () => {
      post.mockResolvedValue({ ...POST, details: { applyBy: new Date().toISOString().slice(0, 10) } });
      const state = await service.state(IND_USER, 'individual', 'post-1');
      expect(state.closed).toBe(false);
    });

    it('reports an existing application', async () => {
      postApplication.findUnique.mockResolvedValue({ status: 'shortlisted' });
      const state = await service.state(IND_USER, 'individual', 'post-1');
      expect(state).toMatchObject({ applied: true, status: 'shortlisted' });
    });
  });

  describe('create', () => {
    it('creates the application, submitted, and audits it', async () => {
      const result = await service.create(IND_USER, { postId: 'post-1', note: 'I would love this' });
      expect(result).toEqual({ status: 'submitted' });
      expect(postApplication.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ applicantId: IND_USER, status: 'submitted' }),
        }),
      );
      expect(audit.logAction).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'application_create', actorId: IND_USER }),
      );
    });

    it('answers 404 when the post does not exist or is not published', async () => {
      post.mockResolvedValue(null);
      await expect(service.create(IND_USER, { postId: 'post-1' })).rejects.toBeInstanceOf(NotFoundException);
      expect(postApplication.create).not.toHaveBeenCalled();
    });

    it('answers 403 for a post by an individual', async () => {
      post.mockResolvedValue({ ...POST, accountType: 'individual' });
      await expect(service.create(IND_USER, { postId: 'post-1' })).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('refuses when the applyBy date has passed', async () => {
      post.mockResolvedValue({ ...POST, details: { applyBy: '2026-11-01' } });
      await expect(service.create(IND_USER, { postId: 'post-1' })).rejects.toMatchObject({
        message: APPLICATIONS_MESSAGES.CLOSED,
      });
    });

    it('refuses without a resume on the profile', async () => {
      userResume.findUnique.mockResolvedValue(null);
      await expect(service.create(IND_USER, { postId: 'post-1' })).rejects.toMatchObject({
        message: APPLICATIONS_MESSAGES.NO_RESUME,
      });
    });

    it('answers 409 for a duplicate application', async () => {
      postApplication.create.mockRejectedValue(uniqueViolation());
      await expect(service.create(IND_USER, { postId: 'post-1' })).rejects.toBeInstanceOf(ConflictException);
    });

    it('stores a long note as given — the DTO enforces the 2,000 cap', async () => {
      await service.create(IND_USER, { postId: 'post-1', note: 'x'.repeat(2000) });
      expect(postApplication.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ note: 'x'.repeat(2000) }),
        }),
      );
    });
  });

  describe('sent', () => {
    it('returns the applicant’s rows newest first, capped and with owner names', async () => {
      postApplication.findMany.mockResolvedValue([
        { id: 'a1', postId: 'post-1', note: null, status: 'submitted', createdAt: new Date('2026-11-02'), updatedAt: new Date('2026-11-02'), post: POST },
        { id: 'a2', postId: 'post-2', note: 'Hi', status: 'shortlisted', createdAt: new Date('2026-11-03'), updatedAt: new Date('2026-11-03'), post: { ...POST, id: 'post-2', accountType: 'institution', accountId: 'inst-1' } },
      ]);

      const sent = await service.sent(IND_USER);

      expect(postApplication.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ take: LIST_MAX, orderBy: { createdAt: 'desc' } }),
      );
      expect(sent.applications.map((a) => a.ownerName)).toEqual(['Acme Labs', 'City College']);
      expect(sent.applications.map((a) => a.ownerKind)).toEqual(['organization', 'institution']);
    });
  });

  describe('received', () => {
    it('is scoped to the receiving account’s posts and hides withdrawn applications', async () => {
      postApplication.findMany.mockResolvedValue([
        { id: 'a1', note: null, status: 'submitted', createdAt: new Date('2026-11-02'), updatedAt: new Date('2026-11-02'), applicantId: IND_USER, post: { id: 'post-1', title: 'Embedded Systems Intern', postType: 'internship_opening' }, applicant: { fullName: 'Asha Rao', username: 'asha' } },
      ]);

      const received = await service.received(ORG_ADMIN);

      expect(postApplication.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { status: { not: 'withdrawn' }, post: { accountType: 'organization', accountId: 'org-1' } },
        }),
      );
      expect(received.applications).toHaveLength(1);
      expect(received.applications[0]).toMatchObject({ applicantName: 'Asha Rao', hasResume: true });
    });

    it('answers 403 when the organisation has no active admin membership', async () => {
      orgMember.mockResolvedValue(null);
      await expect(service.received(ORG_ADMIN)).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('answers 403 for an institution account without an active institution membership', async () => {
      user.mockResolvedValue({ accountType: 'institution', accountState: 'active' });
      institutionMember.mockResolvedValue(null);
      await expect(service.received(INST_ADMIN)).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('marks a removed resume as absent', async () => {
      postApplication.findMany.mockResolvedValue([
        { id: 'a1', note: null, status: 'submitted', createdAt: new Date('2026-11-02'), updatedAt: new Date('2026-11-02'), applicantId: 'gone', post: { id: 'post-1', title: 'T', postType: 'job_opening' }, applicant: { fullName: 'A', username: 'a' } },
      ]);
      userResume.findMany.mockResolvedValue([]);
      const received = await service.received(ORG_ADMIN);
      expect(received.applications[0].hasResume).toBe(false);
    });
  });

  describe('setStatus', () => {
    it('sets shortlisted or rejected, and audits', async () => {
      postApplication.findFirst.mockResolvedValue({ id: 'app-1', status: 'submitted' });
      postApplication.update.mockResolvedValue({ id: 'app-1', status: 'shortlisted' });

      const updated = await service.setStatus(ORG_ADMIN, 'app-1', { status: 'shortlisted' });

      expect(updated).toEqual({ id: 'app-1', status: 'shortlisted' });
      expect(audit.logAction).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'application_status', actorId: ORG_ADMIN }),
      );
    });

    it('answers 404 when the application is not this account’s (never 403)', async () => {
      postApplication.findFirst.mockResolvedValue(null);
      await expect(service.setStatus(ORG_ADMIN, 'app-1', { status: 'rejected' })).rejects.toBeInstanceOf(NotFoundException);
    });

    it('answers 409 when the application was withdrawn', async () => {
      postApplication.findFirst.mockResolvedValue({ id: 'app-1', status: 'withdrawn' });
      await expect(service.setStatus(ORG_ADMIN, 'app-1', { status: 'rejected' })).rejects.toBeInstanceOf(ConflictException);
      expect(postApplication.update).not.toHaveBeenCalled();
    });
  });

  describe('withdraw', () => {
    it('withdraws a submitted application', async () => {
      postApplication.findFirst.mockResolvedValue({ id: 'app-1', status: 'submitted' });
      postApplication.update.mockResolvedValue({ id: 'app-1', status: 'withdrawn' });

      await service.withdraw(IND_USER, 'app-1');

      expect(postApplication.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: { status: 'withdrawn' } }),
      );
      expect(audit.logAction).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'application_withdraw' }),
      );
    });

    it('allows withdrawing a shortlisted application', async () => {
      postApplication.findFirst.mockResolvedValue({ id: 'app-1', status: 'shortlisted' });
      postApplication.update.mockResolvedValue({ id: 'app-1', status: 'withdrawn' });
      await service.withdraw(IND_USER, 'app-1');
      expect(postApplication.update).toHaveBeenCalled();
    });

    it('refuses to withdraw a rejected application', async () => {
      postApplication.findFirst.mockResolvedValue({ id: 'app-1', status: 'rejected' });
      await expect(service.withdraw(IND_USER, 'app-1')).rejects.toBeInstanceOf(ConflictException);
    });

    it('answers 404 for somebody else’s application', async () => {
      postApplication.findFirst.mockResolvedValue(null);
      await expect(service.withdraw(IND_USER, 'app-1')).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('resumeFor', () => {
    it('streams the applicant’s live resume to the receiving admin', async () => {
      postApplication.findFirst.mockResolvedValue({ id: 'app-1', applicantId: 'applicant-1' });
      userResume.findUnique.mockResolvedValue({
        content: Buffer.from('pdf-bytes'),
        storageRef: null,
        scanStatus: 'clean',
        contentType: 'application/pdf',
        fileName: 'asha.pdf',
        sizeBytes: 9,
        uploadedAt: new Date('2026-11-01T00:00:00.000Z'),
      });

      const resume = await service.resumeFor(ORG_ADMIN, 'app-1');

      expect(resume).toMatchObject({ fileName: 'asha.pdf', contentType: 'application/pdf', sizeBytes: 9 });
      expect(Buffer.from(resume.content).toString()).toBe('pdf-bytes');
      // Every download of someone else's resume is on record: who, whose, which application.
      expect(audit.logAction).toHaveBeenCalledWith(
        expect.objectContaining({
          actorId: ORG_ADMIN,
          actorType: 'user',
          action: 'resume_download',
          entityType: 'user',
          entityId: 'applicant-1',
          newValue: { applicationId: 'app-1' },
        }),
      );
    });

    it('never serves a resume that no malware scanner has cleared', async () => {
      postApplication.findFirst.mockResolvedValue({ id: 'app-1', applicantId: 'applicant-1' });
      userResume.findUnique.mockResolvedValue({
        content: Buffer.from('pdf-bytes'),
        storageRef: null,
        scanStatus: 'pending',
        contentType: 'application/pdf',
        fileName: 'asha.pdf',
        sizeBytes: 9,
        uploadedAt: new Date('2026-11-01T00:00:00.000Z'),
      });
      await expect(service.resumeFor(ORG_ADMIN, 'app-1')).rejects.toMatchObject({ status: 409 });
      // Nothing was handed out, so nothing is recorded as downloaded.
      expect(audit.logAction).not.toHaveBeenCalledWith(expect.objectContaining({ action: 'resume_download' }));
    });

    it('answers 404 when the application is not this account’s', async () => {
      postApplication.findFirst.mockResolvedValue(null);
      await expect(service.resumeFor(ORG_ADMIN, 'app-1')).rejects.toBeInstanceOf(NotFoundException);
    });

    it('answers 404 with a distinct message when the applicant removed their resume', async () => {
      postApplication.findFirst.mockResolvedValue({ id: 'app-1', applicantId: 'applicant-1' });
      userResume.findUnique.mockResolvedValue(null);

      await expect(service.resumeFor(ORG_ADMIN, 'app-1')).rejects.toMatchObject({
        message: APPLICATIONS_MESSAGES.RESUME_GONE,
      });
    });
  });
});
