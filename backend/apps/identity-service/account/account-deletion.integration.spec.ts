/// <reference types="jest" />

import 'dotenv/config';

import { randomUUID } from 'node:crypto';

import { jest } from '@jest/globals';
import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';

import { AuditService } from '../../../libs/audit/audit.service';
import { SessionService } from '../auth/session/session.service';
import { TrustedDeviceService } from '../auth/session/trusted-device.service';
import { PrismaModule } from '../../../libs/database/postgres/prisma.module';
import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import { REDIS_CLIENT } from '../../../libs/cache/redis.constants';
import { AccountDeletionService } from './account-deletion.service';
import { AccountService } from './account.service';

import { notificationsTable } from '../../../test/support/notifications-table';
import { NotificationStore } from '../../notification-service/notifications/notification.store';
const databaseUrl = process.env.DATABASE_URL;
const isCi =
  process.env.CI === 'true' || process.env.GITHUB_ACTIONS === 'true' || process.env.VERCEL === '1';
if (!databaseUrl && isCi) throw new Error('account deletion tests require DATABASE_URL.');
const describeDb = databaseUrl ? describe : describe.skip;

const CTX = { sessionId: randomUUID(), ipAddress: '203.0.113.9', userAgent: 'jest' };

/**
 * Erasing an account on the real tables and constraints (DPDP Act s.12). The
 * password check, the session store and Redis are stand-ins; everything that
 * touches the database is real, so a foreign key or a CHECK that would block
 * the erasure shows up here. (audit_log is append-only, so the emptied account
 * rows stay in the test database, which is also what production does.)
 */
describeDb('Account deletion (real database)', () => {
  let module: TestingModule;
  let prisma: PrismaService;
  let notes: ReturnType<typeof notificationsTable>;
  let deletion: AccountDeletionService;
  const assertCurrentPassword = jest.fn(async (_id: string, _hash: string, _password: string) => undefined);
  const revokeAll = jest.fn(async (_id: string) => undefined);
  const revokeDevices = jest.fn(async (_id: string) => 0);
  const redisDel = jest.fn(async (..._keys: string[]) => 0);

  const tag = () => randomUUID().slice(0, 8);

  const person = async (over: Record<string, unknown> = {}) => {
    const t = tag();
    return (
      await prisma.user.create({
        data: {
          fullName: `Erase ${t}`,
          firstName: 'Erase',
          lastName: t,
          username: `er${t}`,
          email: `erase-${t}@iihub.test`,
          phone: `9${Math.floor(Math.random() * 1e9).toString().padStart(9, '0')}`,
          consentAt: new Date(),
          accountState: 'active',
          avatarUrl: 'https://example.test/me.png',
          bio: 'About me',
          location: 'Chennai, Tamil Nadu',
          skills: ['python'],
          accountRole: ['student'],
          dateOfBirth: new Date('2001-05-14'),
          ...over,
        },
      })
    ).id;
  };

  beforeAll(async () => {
    module = await Test.createTestingModule({
      imports: [PrismaModule],
      providers: [
        AccountDeletionService,
        NotificationStore,
        AuditService,
        { provide: AccountService, useValue: { assertCurrentPassword } },
        { provide: SessionService, useValue: { revokeAll } },
        { provide: TrustedDeviceService, useValue: { revokeAll: revokeDevices } },
        { provide: REDIS_CLIENT, useValue: { del: redisDel } },
      ],
    }).compile();
    prisma = module.get(PrismaService);
    notes = notificationsTable(module.get(NotificationStore, { strict: false }));
    deletion = module.get(AccountDeletionService);
  });

  afterAll(async () => {
    await module.close();
  });

  beforeEach(() => {
    [assertCurrentPassword, revokeAll, revokeDevices, redisDel].forEach((fn) => fn.mockClear());
  });

  it('empties the account and removes what the person made, but keeps the account row and the audit log', async () => {
    const me = await person({ passwordHash: 'hash' });
    const other = await person();
    const org = await prisma.organization.create({ data: { legalName: `Org ${tag()}`, domain: `${tag()}.example.test`, orgType: 'startup', status: 'approved' } });

    const mine = await prisma.post.create({
      data: { authorId: me, accountType: 'individual', accountId: me, postType: 'hackathon', status: 'published', title: 'My secret project', body: 'Private words', details: { tags: 'iot' }, publishedAt: new Date() },
    });
    await prisma.postAttachment.create({ data: { postId: mine.id, storageRef: `refs/${tag()}`, fileName: 'a.pdf', contentType: 'application/pdf', sizeBytes: 10, uploadedBy: me } });
    const theirs = await prisma.post.create({
      data: { authorId: other, accountType: 'individual', accountId: other, postType: 'hackathon', status: 'published', title: 'Their post', body: 'Hello', details: {}, publishedAt: new Date() },
    });
    await prisma.postComment.create({ data: { postId: theirs.id, authorId: me, body: 'my review' } });
    await prisma.postLike.create({ data: { postId: theirs.id, userId: me } });
    await prisma.postReshare.create({ data: { postId: theirs.id, userId: me } });

    await notes.create({ data: { userId: me, type: 'comment', title: 'T', eventId: randomUUID() } });
    await notes.create({ data: { userId: other, type: 'comment', title: 'T', body: 'my words', actorId: me, eventId: randomUUID() } });
    await prisma.userConnection.create({ data: { requesterId: me, addresseeId: other } });
    await prisma.orgFollow.create({ data: { userId: me, orgId: org.id } });
    const rule = await prisma.notificationRule.create({ data: { userId: me, name: 'Mine', conditions: { tags: ['iot'] } } });
    await prisma.notificationRuleAnchor.create({ data: { ruleId: rule.id, facet: 'tag', value: 'iot' } });
    await prisma.notificationPreference.create({ data: { userId: me } });
    await prisma.userEducation.create({ data: { userId: me, institutionName: 'Some College', qualificationLevel: 'bachelor' } });
    await prisma.userEmployment.create({ data: { userId: me, organisationName: 'Acme', title: 'Engineer' } });
    await prisma.userResume.create({ data: { userId: me, fileName: 'cv.pdf', contentType: 'application/pdf', sizeBytes: 3, content: Buffer.from('cv!') } });

    await expect(deletion.deleteAccount(me, { confirm: 'DELETE', password: 'right' }, CTX)).resolves.toEqual({ deleted: true });
    expect(assertCurrentPassword).toHaveBeenCalledWith(me, 'hash', 'right');

    // The account row stays, emptied: nothing that identifies the person is left.
    const row = await prisma.user.findUniqueOrThrow({ where: { id: me } });
    expect(row).toMatchObject({
      fullName: 'Deleted user',
      firstName: 'Deleted',
      lastName: null,
      phone: null,
      passwordHash: null,
      oauthSub: null,
      avatarUrl: null,
      bio: null,
      location: null,
      dateOfBirth: null,
      skills: [],
      accountRole: [],
      accountState: 'deleted',
      allowAlertMatching: false,
      visibility: 'private',
    });
    expect(row.email).toBe(`deleted-${me}@deleted.invalid`);
    expect(row.deletedAt).not.toBeNull();

    // What they made is gone.
    const post = await prisma.post.findUniqueOrThrow({ where: { id: mine.id } });
    expect(post).toMatchObject({ title: '[deleted]', body: null, details: {} });
    expect(post.deletedAt).not.toBeNull();
    expect(await prisma.postAttachment.count({ where: { postId: mine.id } })).toBe(0);
    expect(await prisma.postComment.count({ where: { authorId: me } })).toBe(0);
    expect(await prisma.postLike.count({ where: { userId: me } })).toBe(0);
    expect(await prisma.postReshare.count({ where: { userId: me } })).toBe(0);
    expect(await notes.count({ where: { OR: [{ userId: me }, { actorId: me }] } })).toBe(0);
    expect(await prisma.userConnection.count({ where: { OR: [{ requesterId: me }, { addresseeId: me }] } })).toBe(0);
    expect(await prisma.orgFollow.count({ where: { userId: me } })).toBe(0);
    expect(await prisma.notificationRule.count({ where: { userId: me } })).toBe(0);
    expect(await prisma.notificationRuleAnchor.count({ where: { ruleId: rule.id } })).toBe(0);
    expect(await prisma.notificationPreference.count({ where: { userId: me } })).toBe(0);
    expect(await prisma.userEducation.count({ where: { userId: me } })).toBe(0);
    expect(await prisma.userEmployment.count({ where: { userId: me } })).toBe(0);
    expect(await prisma.userResume.count({ where: { userId: me } })).toBe(0);

    // Other people's data is untouched.
    expect((await prisma.post.findUniqueOrThrow({ where: { id: theirs.id } })).title).toBe('Their post');
    expect((await prisma.user.findUniqueOrThrow({ where: { id: other } })).fullName).toMatch(/^Erase /);

    // The log proves it happened, without holding any detail of the person.
    const logs = await prisma.auditLog.findMany({ where: { actorId: me, action: 'account_delete' } });
    expect(logs).toHaveLength(1);
    expect(JSON.stringify(logs[0])).not.toContain('Erase');

    // Sign-in is cut off everywhere.
    expect(revokeAll).toHaveBeenCalledWith(me);
    expect(revokeDevices).toHaveBeenCalledWith(me);
    expect(redisDel).toHaveBeenCalledWith(`notif:${me}:count`, `notif:${me}:latest`);
  });

  it('asks for the password when the account has one, and stops when it is wrong', async () => {
    const me = await person({ passwordHash: 'hash' });
    await expect(deletion.deleteAccount(me, { confirm: 'DELETE' }, CTX)).rejects.toBeInstanceOf(BadRequestException);

    assertCurrentPassword.mockRejectedValueOnce(new ForbiddenException('wrong'));
    await expect(deletion.deleteAccount(me, { confirm: 'DELETE', password: 'nope' }, CTX)).rejects.toBeInstanceOf(ForbiddenException);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: me } })).accountState).toBe('active'); // nothing happened
  });

  it('needs no password for an account without one (sign-in with Google)', async () => {
    const me = await person({ passwordHash: null, authProvider: 'google', oauthSub: `sub-${tag()}` });
    await expect(deletion.deleteAccount(me, { confirm: 'DELETE' }, CTX)).resolves.toEqual({ deleted: true });
    expect(assertCurrentPassword).not.toHaveBeenCalled();
    expect((await prisma.user.findUniqueOrThrow({ where: { id: me } })).oauthSub).toBeNull();
  });

  it('refuses an organisation account, and an account that is already gone', async () => {
    const org = await person({ accountType: 'organization' });
    await expect(deletion.deleteAccount(org, { confirm: 'DELETE' }, CTX)).rejects.toBeInstanceOf(ConflictException);

    const me = await person();
    await deletion.deleteAccount(me, { confirm: 'DELETE' }, CTX);
    await expect(deletion.deleteAccount(me, { confirm: 'DELETE' }, CTX)).rejects.toBeInstanceOf(NotFoundException);
    await expect(deletion.deleteAccount(randomUUID(), { confirm: 'DELETE' }, CTX)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('frees the email and the handle for someone else to use', async () => {
    const email = `reuse-${tag()}@iihub.test`;
    const first = await person({ email });
    await deletion.deleteAccount(first, { confirm: 'DELETE' }, CTX);
    await expect(person({ email })).resolves.toBeDefined();
  });
});
