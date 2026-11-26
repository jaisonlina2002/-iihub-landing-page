import 'dotenv/config';

import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { ConfigModule } from '@nestjs/config';
import { Test, type TestingModule } from '@nestjs/testing';

import { describeWithDatabaseAndRedis } from '../../../test/support/integration-gates';
import { AuditModule } from '../../../libs/audit/audit.module';
import { RedisModule } from '../../../libs/cache/redis.module';
import { REDIS_CLIENT } from '../../../libs/cache/redis.constants';
import { PrismaModule } from '../../../libs/database/postgres/prisma.module';
import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import { OTP_PROVIDER } from '../otp/otp.constants';
import type { OtpProvider } from '../otp/otp-provider.interface';
import { DomainVerificationService } from './domain-verification.service';
import { DomainVerificationWorker } from './domain-verification.worker';
import { EmailDomainListService } from './email-domain-list.service';
import { EmailsModule } from './emails.module';
import { UserEmailsService } from './user-emails.service';

const describeStack = describeWithDatabaseAndRedis('Emails and the verified tick');

/**
 * The verified work-email tick and Settings -> Emails against real rows: the
 * users trigger keeps the primary email in step, a proved work address earns
 * the tick, a free one never does, removing or replacing the qualifying
 * address takes it away, and the free-mail list change re-checks everyone.
 */
describeStack('Emails and the verified work-email tick (integration)', () => {
  let moduleRef: TestingModule;
  let prisma: PrismaService;
  let emails: UserEmailsService;
  let badges: DomainVerificationService;
  let domains: EmailDomainListService;
  let worker: DomainVerificationWorker;
  let redis: { del: (key: string) => Promise<number>; keys: (p: string) => Promise<string[]> };
  const suffix = randomUUID().replace(/-/g, '').slice(0, 10);
  let counter = 0;
  const sent: { to: string; code: string }[] = [];
  const ctx = { sessionId: randomUUID() };

  const provider: OtpProvider = {
    name: 'test',
    sendEmail: jest.fn(async (to: string, code: string) => void sent.push({ to, code })),
    sendSms: jest.fn(async () => undefined),
  };

  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }), PrismaModule, AuditModule, RedisModule, EmailsModule],
    })
      .overrideProvider(OTP_PROVIDER)
      .useValue(provider)
      .compile();
    await moduleRef.init();
    prisma = moduleRef.get(PrismaService);
    emails = moduleRef.get(UserEmailsService);
    badges = moduleRef.get(DomainVerificationService);
    domains = moduleRef.get(EmailDomainListService);
    worker = moduleRef.get(DomainVerificationWorker);
    redis = moduleRef.get(REDIS_CLIENT);
  }, 60000);

  afterAll(async () => {
    await prisma.freeEmailDomain.deleteMany({ where: { domain: { endsWith: `${suffix}.test` } } });
    await moduleRef.close();
  });

  beforeEach(async () => {
    sent.length = 0;
    domains.forget();
  });

  const workDomain = () => `college-${++counter}-${suffix}.test`;

  /** A person whose sign-in email is already verified, as after sign-up. */
  const makeUser = async (email: string, opts: { verified?: boolean; provider?: string } = {}) => {
    const tag = `${++counter}`;
    const user = await prisma.user.create({
      data: {
        fullName: `Person ${tag}`,
        firstName: 'Person',
        username: `em${tag}${suffix}`,
        email,
        authProvider: opts.provider ?? 'email',
        consentAt: new Date(),
        accountState: 'active',
        emailVerified: opts.verified ?? true,
      },
    });
    return user.id;
  };

  const tick = (userId: string) =>
    prisma.user.findUnique({
      where: { id: userId },
      select: { verificationBadge: true, verifiedDomain: true, verifiedEmailId: true },
    });
  const audits = (userId: string, action: string) =>
    prisma.auditLog.count({ where: { entityId: userId, action } });
  const lastCode = () => sent[sent.length - 1].code;

  describe('the primary email row (users trigger)', () => {
    it('is created with the account and follows the sign-in email and its proof', async () => {
      const email = `p-${++counter}@${workDomain()}`;
      const id = await makeUser(email, { verified: false });

      let rows = await prisma.userEmail.findMany({ where: { userId: id } });
      expect(rows).toEqual([expect.objectContaining({ email, isPrimary: true, isVerified: false })]);

      await prisma.user.update({ where: { id }, data: { emailVerified: true } });
      rows = await prisma.userEmail.findMany({ where: { userId: id } });
      expect(rows[0]).toMatchObject({ isVerified: true, verificationMethod: 'otp' });
    });
  });

  describe('evaluate', () => {
    it('grants the tick for a proved work email, audits it once, and is idempotent', async () => {
      const domain = workDomain();
      const id = await makeUser(`asha@${domain}`);

      await expect(badges.evaluate(id, 'email_verified')).resolves.toMatchObject({ verified: true, changed: true, domain });
      await expect(badges.evaluate(id, 'email_verified')).resolves.toMatchObject({ verified: true, changed: false });
      expect(await tick(id)).toMatchObject({ verificationBadge: true, verifiedDomain: domain });
      expect(await audits(id, 'verified_badge_granted')).toBe(1);
    });

    it.each(['gmail.com', 'yahoo.co.in', 'mail.gmail.com', 'mailinator.com'])(
      'never ticks a free or disposable address (%s)',
      async (host) => {
        const id = await makeUser(`p${++counter}-${suffix}@${host}`);
        await badges.evaluate(id, 'email_verified');
        expect(await tick(id)).toMatchObject({ verificationBadge: false, verifiedDomain: null });
      },
    );

    it('needs the address to be proved: an unverified work email earns nothing', async () => {
      const id = await makeUser(`unproved@${workDomain()}`, { verified: false });
      await badges.evaluate(id, 'email_verified');
      expect((await tick(id))?.verificationBadge).toBe(false);
    });
  });

  describe('Settings -> Emails', () => {
    it('a Gmail user adds and verifies a work email (tick), then removes it (tick gone)', async () => {
      const id = await makeUser(`gm${++counter}-${suffix}@gmail.com`);
      const domain = workDomain();

      let view = await emails.add(id, `Asha@${domain.toUpperCase()}`, ctx);
      const added = view.emails.find((e) => !e.isPrimary)!;
      expect(added).toMatchObject({ email: `asha@${domain}`, isVerified: false, workDomain: true });
      expect(sent[sent.length - 1].to).toBe(`asha@${domain}`);
      expect(view.verified).toBe(false);

      view = await emails.verify(id, added.id, lastCode(), ctx);
      expect(view).toMatchObject({ verified: true, verifiedDomain: domain });

      view = await emails.remove(id, added.id, ctx);
      expect(view).toMatchObject({ verified: false, verifiedDomain: null });
      expect(await audits(id, 'verified_badge_revoked')).toBe(1);
      expect(await audits(id, 'email_remove')).toBe(1);
    });

    it('making a free address primary keeps the tick while the work address stays proved', async () => {
      const domain = workDomain();
      const id = await makeUser(`dean@${domain}`);
      await badges.evaluate(id, 'email_verified');

      let view = await emails.add(id, `dean${++counter}-${suffix}@gmail.com`, ctx);
      const gmail = view.emails.find((e) => !e.isPrimary)!;
      await emails.verify(id, gmail.id, lastCode(), ctx);
      view = await emails.makePrimary(id, gmail.id, ctx);

      expect(view.emails.find((e) => e.isPrimary)?.email).toBe(gmail.email);
      expect((await prisma.user.findUnique({ where: { id }, select: { email: true } }))?.email).toBe(gmail.email);
      expect(view.verified).toBe(true);

      // Removing the old work address now takes the tick away.
      const work = view.emails.find((e) => e.email === `dean@${domain}`)!;
      view = await emails.remove(id, work.id, ctx);
      expect(view.verified).toBe(false);
    });

    it('one address, one person: a proved address cannot be added by someone else', async () => {
      const domain = workDomain();
      const ownerEmail = `own${++counter}-${suffix}@gmail.com`;
      const owner = await makeUser(ownerEmail);
      let view = await emails.add(owner, `shared@${domain}`, ctx);
      await emails.verify(owner, view.emails.find((e) => !e.isPrimary)!.id, lastCode(), ctx);

      const other = await makeUser(`oth${++counter}-${suffix}@gmail.com`);
      await expect(emails.add(other, `shared@${domain}`, ctx)).rejects.toMatchObject({ status: 409 });
      // Nor someone's sign-in email.
      await expect(emails.add(other, ownerEmail, ctx)).rejects.toMatchObject({ status: 409 });
      view = await emails.list(other);
      expect(view.emails).toHaveLength(1);
    });

    it('refuses to remove the sign-in email, and to make an unverified address primary', async () => {
      const id = await makeUser(`rm${++counter}-${suffix}@gmail.com`);
      const view = await emails.add(id, `later@${workDomain()}`, ctx);
      const primary = view.emails.find((e) => e.isPrimary)!;
      const pending = view.emails.find((e) => !e.isPrimary)!;

      await expect(emails.remove(id, primary.id, ctx)).rejects.toMatchObject({ status: 403 });
      await expect(emails.makePrimary(id, pending.id, ctx)).rejects.toMatchObject({ status: 403 });
      // Someone else's row is not found.
      const stranger = await makeUser(`st${++counter}-${suffix}@gmail.com`);
      await expect(emails.remove(stranger, pending.id, ctx)).rejects.toMatchObject({ status: 404 });
    });

    it('a wrong code does not verify', async () => {
      const id = await makeUser(`wc${++counter}-${suffix}@gmail.com`);
      const view = await emails.add(id, `wrong@${workDomain()}`, ctx);
      const pending = view.emails.find((e) => !e.isPrimary)!;
      const wrong = lastCode() === '000000' ? '111111' : '000000';
      await expect(emails.verify(id, pending.id, wrong, ctx)).rejects.toBeDefined();
      expect((await emails.list(id)).emails.find((e) => e.id === pending.id)?.isVerified).toBe(false);
    });
  });

  describe('the free-mail list changing', () => {
    it('adding a domain revokes its ticks; removing it grants them again (reconcile)', async () => {
      const domain = workDomain();
      const id = await makeUser(`lc@${domain}`);
      await badges.evaluate(id, 'email_verified');
      expect((await tick(id))?.verificationBadge).toBe(true);

      await prisma.freeEmailDomain.create({ data: { domain, kind: 'free' } });
      domains.forget();
      await badges.reconcile('list_changed');
      expect((await tick(id))?.verificationBadge).toBe(false);

      await prisma.freeEmailDomain.delete({ where: { domain } });
      domains.forget();
      await badges.reconcile('list_changed');
      expect((await tick(id))?.verificationBadge).toBe(true);
    });

    it('the backfill grants existing people their tick and is idempotent', async () => {
      const id = await makeUser(`bf@${workDomain()}`);
      // An existing account: proved address, no tick recorded yet.
      expect((await tick(id))?.verificationBadge).toBe(false);

      await badges.reconcile('backfill');
      expect((await tick(id))?.verificationBadge).toBe(true);
      const granted = await audits(id, 'verified_badge_granted');
      await badges.reconcile('backfill');
      expect(await audits(id, 'verified_badge_granted')).toBe(granted);
    });

    it('the worker reconciles only when the list fingerprint changed', async () => {
      await redis.del('emails:free-domains:reconciled');
      await expect(worker.reconcileIfListChanged()).resolves.toBe(true);
      await expect(worker.reconcileIfListChanged()).resolves.toBe(false);
    });
  });

  describe('retention', () => {
    it('purges secondary addresses never verified after 7 days, never a primary one', async () => {
      const id = await makeUser(`ret${++counter}-${suffix}@gmail.com`);
      const view = await emails.add(id, `old@${workDomain()}`, ctx);
      const pending = view.emails.find((e) => !e.isPrimary)!;
      await prisma.userEmail.update({
        where: { id: pending.id },
        data: { createdAt: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000) },
      });

      await worker.purgeUnverified();
      const left = await prisma.userEmail.findMany({ where: { userId: id } });
      expect(left).toEqual([expect.objectContaining({ isPrimary: true })]);
    });
  });
});
