import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import type Redis from 'ioredis';

import { AuditService, type AuditActionKind } from '../../../libs/audit/audit.service';
import { REDIS_CLIENT } from '../../../libs/cache/redis.constants';
import { SUBJECT_USER } from '../../../libs/contracts/events';
import { Prisma } from '../../../libs/database/generated/prisma/client';
import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import { EventOutboxService } from '../../../libs/events/event-outbox.service';
import { OtpService } from '../otp/otp.service';
import { DomainVerificationService } from './domain-verification.service';
import { EmailDomainListService } from './email-domain-list.service';
import { emailDomainOf, isWorkDomain, normaliseDomain } from './email-domains';
import { emailHeldByAnother } from './email-ownership';

/** Secondary addresses a person may keep besides the sign-in one. */
export const MAX_SECONDARY_EMAILS = 5;
/** New addresses a person may add per day (each sends a code). */
export const DAILY_ADDS = 10;

export const EMAIL_MESSAGES = {
  INVALID: 'Enter a valid email address.',
  ALREADY_YOURS: 'That email is already on your account.',
  IN_USE: 'That email is already used by another account.',
  TOO_MANY: `You can add up to ${MAX_SECONDARY_EMAILS} extra emails. Remove one first.`,
  DAILY_LIMIT: 'You have added several emails today. Try again tomorrow.',
  NOT_FOUND: 'Email not found.',
  ALREADY_VERIFIED: 'This email is already verified.',
  NOT_VERIFIED: 'Verify this email before making it your sign-in email.',
  REMOVE_PRIMARY: 'This is your sign-in email. Make another verified email your sign-in email first.',
  REMOVE_LAST_VERIFIED: 'You need at least one verified email on your account.',
  ALREADY_PRIMARY: 'This is already your sign-in email.',
} as const;

export interface EmailContext {
  sessionId: string;
  ipAddress?: string;
  userAgent?: string;
}

export interface EmailView {
  id: string;
  email: string;
  isPrimary: boolean;
  isVerified: boolean;
  verifiedAt: string | null;
  /** Whether this address can earn the verified tick (a work domain). */
  workDomain: boolean;
}

export interface EmailsView {
  emails: EmailView[];
  /** The person's own tick, and the domain that earned it. */
  verified: boolean;
  verifiedDomain: string | null;
}

const otpKeyFor = (emailId: string) => `email-add:${emailId}`;
const dailyKey = (userId: string) => `emails:adds:${userId}`;

const isUniqueViolation = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';

/**
 * Settings -> Emails: a person's sign-in email plus secondary addresses they
 * add, each proved by a code sent to it (the same CPaaS email code as
 * sign-up). Proving a work address earns the verified tick
 * (DomainVerificationService); the tick is re-checked after every change.
 */
@Injectable()
export class UserEmailsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly otp: OtpService,
    private readonly audit: AuditService,
    private readonly badges: DomainVerificationService,
    private readonly domains: EmailDomainListService,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
    @Optional() private readonly events?: EventOutboxService,
  ) {}

  async list(userId: string): Promise<EmailsView> {
    const [rows, user, list] = await Promise.all([
      this.prisma.userEmail.findMany({
        where: { userId },
        orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }, { id: 'asc' }],
        take: MAX_SECONDARY_EMAILS + 1,
        select: { id: true, email: true, domain: true, isPrimary: true, isVerified: true, verifiedAt: true },
      }),
      this.prisma.user.findUnique({
        where: { id: userId },
        select: { verificationBadge: true, verifiedDomain: true },
      }),
      this.domains.list(),
    ]);
    return {
      emails: rows.map((r) => ({
        id: r.id,
        email: r.email,
        isPrimary: r.isPrimary,
        isVerified: r.isVerified,
        verifiedAt: r.verifiedAt ? r.verifiedAt.toISOString() : null,
        workDomain: isWorkDomain(r.domain, list),
      })),
      verified: user?.verificationBadge ?? false,
      verifiedDomain: user?.verifiedDomain ?? null,
    };
  }

  /** Adds a secondary address and sends it a code. */
  async add(userId: string, raw: string, ctx: EmailContext): Promise<EmailsView> {
    const email = raw.trim().toLowerCase();
    const domain = emailDomainOf(email);
    if (!domain || !/^[^\s@]+@[^\s@]+$/.test(email) || email.length > 150) {
      throw new BadRequestException(EMAIL_MESSAGES.INVALID);
    }

    const user = await this.loadUser(userId);
    const existing = await this.prisma.userEmail.findMany({
      where: { userId },
      select: { email: true, isPrimary: true },
      take: MAX_SECONDARY_EMAILS + 2,
    });
    if (existing.some((e) => e.email === email)) throw new ConflictException(EMAIL_MESSAGES.ALREADY_YOURS);
    if (existing.filter((e) => !e.isPrimary).length >= MAX_SECONDARY_EMAILS) {
      throw new ConflictException(EMAIL_MESSAGES.TOO_MANY);
    }
    if (await emailHeldByAnother(this.prisma, email, userId)) throw new ConflictException(EMAIL_MESSAGES.IN_USE);
    await this.countDailyAdd(userId);

    let row: { id: string };
    try {
      row = await this.prisma.$transaction(async (tx) => {
        const created = await tx.userEmail.create({
          data: { userId, email, domain: normaliseDomain(domain) || domain },
          select: { id: true },
        });
        await this.log(tx, userId, 'email_add', ctx, created.id, domain);
        return created;
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException(EMAIL_MESSAGES.ALREADY_YOURS);
      throw error;
    }

    await this.sendCode(row.id, email, user.firstName);
    return this.list(userId);
  }

  /** Sends a fresh code to an address not yet verified. */
  async resend(userId: string, emailId: string): Promise<{ message: string }> {
    const row = await this.ownRow(userId, emailId);
    if (row.isVerified) throw new ConflictException(EMAIL_MESSAGES.ALREADY_VERIFIED);
    const user = await this.loadUser(userId);
    await this.sendCode(row.id, row.email, user.firstName);
    return { message: 'Verification code sent' };
  }

  /** Proves the address with its code; a work address earns the tick. */
  async verify(userId: string, emailId: string, code: string, ctx: EmailContext): Promise<EmailsView> {
    const row = await this.ownRow(userId, emailId);
    if (row.isVerified) throw new ConflictException(EMAIL_MESSAGES.ALREADY_VERIFIED);

    const result = await this.otp.verify(otpKeyFor(row.id), code);
    if (result.status !== 'verified') this.otp.verifyHttpResult(result);

    // Someone else may have taken it between the code being sent and entered.
    if (await emailHeldByAnother(this.prisma, row.email, userId)) throw new ConflictException(EMAIL_MESSAGES.IN_USE);
    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.userEmail.update({
          where: { id: row.id },
          data: { isVerified: true, verifiedAt: new Date(), verificationMethod: 'otp', updatedAt: new Date() },
        });
        await this.log(tx, userId, 'email_verify', ctx, row.id, row.domain);
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException(EMAIL_MESSAGES.IN_USE);
      throw error;
    }
    await this.badges.evaluate(userId, 'email_verified');
    return this.list(userId);
  }

  /** Removes a secondary address; the tick goes with it unless another work email remains. */
  async remove(userId: string, emailId: string, ctx: EmailContext): Promise<EmailsView> {
    const row = await this.ownRow(userId, emailId);
    if (row.isPrimary) throw new ForbiddenException(EMAIL_MESSAGES.REMOVE_PRIMARY);
    if (row.isVerified) {
      const others = await this.prisma.userEmail.count({
        where: { userId, isVerified: true, NOT: { id: row.id } },
      });
      if (others === 0) throw new ForbiddenException(EMAIL_MESSAGES.REMOVE_LAST_VERIFIED);
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.userEmail.delete({ where: { id: row.id } });
      await this.log(tx, userId, 'email_remove', ctx, row.id, row.domain);
    });
    await this.badges.evaluate(userId, 'email_removed');
    return this.list(userId);
  }

  /**
   * Makes a verified secondary address the sign-in email. The old sign-in
   * address stays on the list as a verified secondary. The caller has already
   * checked the password (AccountService.confirmPassword), like the account
   * email change, so a stolen session cannot move it.
   */
  async makePrimary(userId: string, emailId: string, ctx: EmailContext): Promise<EmailsView> {
    const row = await this.ownRow(userId, emailId);
    if (row.isPrimary) throw new ConflictException(EMAIL_MESSAGES.ALREADY_PRIMARY);
    if (!row.isVerified) throw new ForbiddenException(EMAIL_MESSAGES.NOT_VERIFIED);
    if (await emailHeldByAnother(this.prisma, row.email, userId)) throw new ConflictException(EMAIL_MESSAGES.IN_USE);

    try {
      await this.prisma.$transaction(async (tx) => {
        // The trigger on users moves the primary flag to this row and keeps
        // the old address as a verified secondary.
        await tx.user.update({ where: { id: userId }, data: { email: row.email, emailVerified: true } });
        await this.log(tx, userId, 'email_primary_change', ctx, row.id, row.domain);
        await this.events?.add({ subject: SUBJECT_USER, payload: { userId } }, tx);
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException(EMAIL_MESSAGES.IN_USE);
      throw error;
    }
    await this.badges.evaluate(userId, 'primary_changed');
    return this.list(userId);
  }

  /* ------------------------------------------------------------ helpers */

  private async sendCode(emailId: string, email: string, name?: string | null): Promise<void> {
    await this.otp.assertResendCooldown(otpKeyFor(emailId));
    await this.otp.issueEmailCode(otpKeyFor(emailId), email, name ?? undefined);
  }

  private async countDailyAdd(userId: string): Promise<void> {
    const key = dailyKey(userId);
    const count = await this.redis.incr(key);
    if (count === 1) await this.redis.expire(key, 24 * 60 * 60);
    if (count > DAILY_ADDS) {
      throw new HttpException(EMAIL_MESSAGES.DAILY_LIMIT, HttpStatus.TOO_MANY_REQUESTS);
    }
  }

  private async ownRow(userId: string, emailId: string) {
    const row = await this.prisma.userEmail.findFirst({
      where: { id: emailId, userId },
      select: { id: true, email: true, domain: true, isPrimary: true, isVerified: true },
    });
    if (!row) throw new NotFoundException(EMAIL_MESSAGES.NOT_FOUND);
    return row;
  }

  private async loadUser(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { firstName: true, deletedAt: true },
    });
    if (!user || user.deletedAt) throw new NotFoundException('Account not found');
    return user;
  }

  /** The log holds the email's id and domain, never the address itself. */
  private async log(
    tx: Prisma.TransactionClient,
    userId: string,
    action: AuditActionKind,
    ctx: EmailContext,
    emailId: string,
    domain: string,
  ): Promise<void> {
    await this.audit.logAction(
      {
        actorId: userId,
        actorType: 'user',
        action,
        entityType: 'user',
        entityId: userId,
        newValue: { emailId, domain },
        sessionId: ctx.sessionId,
        ipAddress: ctx.ipAddress,
        userAgent: ctx.userAgent,
      },
      tx,
    );
  }
}
