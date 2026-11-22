import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  GoneException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import Redis from 'ioredis';

import { AuditService, type AuditActionKind } from '../../../libs/audit/audit.service';
import {
  BCRYPT_COST,
  INDIA_COUNTRY_CODE,
  composeFullName,
} from '../auth/registration/registration.constants';
import { SessionService } from '../auth/session/session.service';
import { TrustedDeviceService } from '../auth/session/trusted-device.service';
import { Prisma } from '../../../libs/database/generated/prisma/client';
import { OtpService } from '../otp/otp.service';
import { NotificationType } from '../../notification-service/notifications/notification-types';
import { NotificationsService } from '../../notification-service/notifications/notifications.service';
import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import { REDIS_CLIENT } from '../../../libs/cache/redis.constants';
import { EventOutboxService } from '../../../libs/events/event-outbox.service';
import { SUBJECT_USER } from '../../../libs/contracts/events';
import {
  ACCOUNT_MESSAGES,
  PASSWORD_ATTEMPTS,
  PENDING_CONTACT_SECONDS,
  otpKey,
  passwordFailKey,
  pendingKey,
} from './account.constants';
import type {
  ChangePasswordDto,
  ContactChannel,
  SendContactCodeDto,
  UpdateDateOfBirthDto,
  UpdateNameDto,
  VerifyContactDto,
} from './dto/account.dto';
import { assertCanChangeDateOfBirth, formatDateOfBirth, parseDateOfBirth } from '../../../libs/common/age';

export interface RequestContext {
  sessionId: string;
  ipAddress?: string;
  userAgent?: string;
}

interface PendingContact {
  /** The address or number the code was sent to (already normalised). */
  value: string;
  /** "verify" = the one already on the account; "change" = a new one. */
  mode: 'verify' | 'change';
}

const isUniqueViolation = (error: unknown, field: 'email' | 'phone') =>
  error instanceof Prisma.PrismaClientKnownRequestError &&
  error.code === 'P2002' &&
  JSON.stringify(error.meta ?? {}).includes(field);

/** How many members the team-member typeahead offers per keystroke. */
const SUGGEST_LIMIT = 8;

export const maskEmail = (email: string): string => {
  const [local, domain = ''] = email.split('@');
  return `${local.slice(0, 1)}***@${domain}`;
};

export const maskPhone = (phone: string): string => `${phone.slice(0, 3)} ••••••${phone.slice(-4)}`;

/** "98765 43210", "+91 98765 43210" or "9876543210" -> "+919876543210"; null if not a mobile number. */
export function normalisePhone(raw: string): string | null {
  const digits = raw.replace(/[\s-]/g, '').replace(/^\+?91(?=\d{10}$)/, '');
  return /^[6-9]\d{9}$/.test(digits) ? `${INDIA_COUNTRY_CODE}${digits}` : null;
}

/**
 * Looking after the signed-in person's own sign-in details: change the
 * password, and verify or change the email and mobile number. A change only
 * takes effect once a code sent to the NEW address or number is entered, and
 * changing needs the current password, so a stolen session alone cannot take
 * over the account.
 */
@Injectable()
export class AccountService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly otp: OtpService,
    private readonly sessions: SessionService,
    private readonly trustedDevices: TrustedDeviceService,
    private readonly audit: AuditService,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
    @Optional() private readonly notifications?: NotificationsService,
    @Optional() private readonly events?: EventOutboxService,
  ) {}

  /** The name shown on the account. Only the name changes; username and email stay. */
  async updateName(userId: string, dto: UpdateNameDto, ctx: RequestContext) {
    const before = await this.loadUser(userId);
    const fullName = composeFullName(dto.firstName, dto.lastName);
    await this.prisma.user.update({
      where: { id: userId },
      data: { fullName, firstName: dto.firstName, lastName: dto.lastName ?? null },
    });
    await this.events?.add({ subject: SUBJECT_USER, payload: { userId } }, this.prisma);
    await this.log(userId, 'name_change', ctx, { fullName });
    return { fullName, firstName: dto.firstName, lastName: dto.lastName ?? null, previous: before.firstName };
  }

  /** Sets the date of birth (private). See assertCanChangeDateOfBirth for when it can change. */
  async updateDateOfBirth(userId: string, dto: UpdateDateOfBirthDto, ctx: RequestContext) {
    const current = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { dateOfBirth: true, createdAt: true },
    });
    if (!current) throw new NotFoundException('Account not found');

    const next = parseDateOfBirth(dto.dateOfBirth);
    assertCanChangeDateOfBirth(current, next);
    await this.prisma.user.update({ where: { id: userId }, data: { dateOfBirth: next } });
    await this.events?.add({ subject: SUBJECT_USER, payload: { userId } }, this.prisma);
    // The date itself is personal data, so the log records only that it was set.
    await this.log(userId, 'dob_set', ctx, { changed: current.dateOfBirth !== null });
    return { dateOfBirth: formatDateOfBirth(next) };
  }

  async changePassword(userId: string, dto: ChangePasswordDto, ctx: RequestContext) {
    const user = await this.loadUser(userId);
    if (!user.passwordHash) throw new BadRequestException(ACCOUNT_MESSAGES.NO_PASSWORD);

    await this.assertCurrentPassword(userId, user.passwordHash, dto.currentPassword);
    if (await bcrypt.compare(dto.newPassword, user.passwordHash)) {
      throw new BadRequestException(ACCOUNT_MESSAGES.SAME_PASSWORD);
    }

    await this.prisma.user.update({
      where: { id: userId },
      data: { passwordHash: await bcrypt.hash(dto.newPassword, BCRYPT_COST) },
    });
    await this.events?.add({ subject: SUBJECT_USER, payload: { userId } }, this.prisma);

    // Every other device is signed out; this one stays.
    for (const id of await this.sessions.listSessionIds(userId)) {
      if (id !== ctx.sessionId) await this.sessions.revoke(userId, id, 'signed_out');
    }
    // Remembered devices (the 30-day "skip the code" cookie) are forgotten too.
    await this.trustedDevices.revokeAll(userId);

    await this.log(userId, 'password_change', ctx);
    // Account & Security: always in the notification centre, always by email. Best effort.
    void this.notifications
      ?.write({
        userId,
        type: NotificationType.SECURITY_ALERT,
        title: 'Your password was changed',
        body: 'If this was not you, reset your password right away and contact support.',
        entityType: 'user',
        entityId: userId,
        eventId: this.notifications.eventIdFor('security_alert', 'password_change', userId, String(Date.now())),
      })
      .catch(() => undefined);
    return { message: 'Password changed. Other devices have been signed out.' };
  }

  async sendContactCode(userId: string, dto: SendContactCodeDto, ctx: RequestContext) {
    const user = await this.loadUser(userId);
    const channel = dto.channel;
    const current = channel === 'email' ? user.email : user.phone;
    const currentVerified = channel === 'email' ? user.emailVerified : user.phoneVerified;

    const wanted = dto.value ? this.normalise(channel, dto.value) : null;
    const changing = wanted !== null && wanted !== current;
    if (wanted !== null && wanted === current && currentVerified) {
      throw new ConflictException(
        channel === 'email' ? ACCOUNT_MESSAGES.SAME_EMAIL : ACCOUNT_MESSAGES.SAME_PHONE,
      );
    }

    let target: string;
    let mode: PendingContact['mode'];
    if (changing) {
      if (channel === 'email' && !user.passwordHash) {
        throw new ForbiddenException(ACCOUNT_MESSAGES.GOOGLE_EMAIL);
      }
      if (user.passwordHash) {
        if (!dto.password) throw new BadRequestException(ACCOUNT_MESSAGES.PASSWORD_REQUIRED);
        await this.assertCurrentPassword(userId, user.passwordHash, dto.password);
      }
      // An organisation or institution admin may only move to an address on
      // its verified work domain: the email is the proof of that domain.
      if (channel === 'email') {
        await this.assertWorkDomainChangeAllowed(userId, user, wanted);
      }
      await this.assertFree(channel, wanted);
      target = wanted;
      mode = 'change';
    } else {
      if (!current) throw new BadRequestException(ACCOUNT_MESSAGES.NO_PHONE);
      if (currentVerified) throw new ConflictException(ACCOUNT_MESSAGES.ALREADY_VERIFIED);
      target = current;
      mode = 'verify';
    }

    await this.otp.assertResendCooldown(otpKey(userId, channel));
    const pending: PendingContact = { value: target, mode };
    await this.redis.set(
      pendingKey(userId, channel),
      JSON.stringify(pending),
      'EX',
      PENDING_CONTACT_SECONDS,
    );

    if (channel === 'email') {
      await this.otp.issueEmailCode(otpKey(userId, channel), target, user.firstName);
    } else {
      await this.otp.issueSmsCode(otpKey(userId, channel), target);
    }

    await this.log(userId, 'contact_code_sent', ctx, { channel, mode });
    return {
      message: 'Verification code sent',
      channel,
      mode,
      sentTo: channel === 'email' ? maskEmail(target) : maskPhone(target),
    };
  }

  async verifyContact(userId: string, dto: VerifyContactDto, ctx: RequestContext) {
    const channel = dto.channel;
    const raw = await this.redis.get(pendingKey(userId, channel));
    if (!raw) throw new GoneException(ACCOUNT_MESSAGES.CODE_EXPIRED);
    const pending = JSON.parse(raw) as PendingContact;

    const result = await this.otp.verify(otpKey(userId, channel), dto.otp);
    if (result.status !== 'verified') this.otp.verifyHttpResult(result);

    try {
      const write = async (db: Prisma.TransactionClient | PrismaService) => {
        await db.user.update({
          where: { id: userId },
          data:
            channel === 'email'
              ? { email: pending.value, emailVerified: true }
              : { phone: pending.value, phoneVerified: true },
        });
        await this.events?.add({ subject: SUBJECT_USER, payload: { userId } }, db as any);
      };
      if (typeof (this.prisma as any).$transaction === 'function') {
        await this.prisma.$transaction(async (tx) => write(tx));
      } else {
        await write(this.prisma);
      }
    } catch (error) {
      // Someone else took it between the code being sent and entered.
      if (isUniqueViolation(error, channel)) {
        throw new ConflictException(
          channel === 'email' ? ACCOUNT_MESSAGES.EMAIL_IN_USE : ACCOUNT_MESSAGES.PHONE_IN_USE,
        );
      }
      throw error;
    }
    await this.redis.del(pendingKey(userId, channel));

    await this.log(
      userId,
      pending.mode === 'change' ? 'contact_change' : 'contact_verify',
      ctx,
      { channel },
    );
    const user = await this.loadUser(userId);
    return {
      message: pending.mode === 'change' ? 'Updated and verified' : 'Verified',
      email: user.email,
      phone: user.phone,
      emailVerified: user.emailVerified,
      phoneVerified: user.phoneVerified,
    };
  }

  /**
   * Platform members matching `query`, for the create form's team-member
   * typeahead. Only the taggable details come back - name, handle, picture
   * and the institution they study or work at - and only for active members
   * whose profile is public: someone who hid their profile stays taggable by
   * typing their name, they are just never suggested. The query needs two
   * characters so one stray keystroke never scans the directory.
   */
  async suggest(userId: string, query: string) {
    const q = query.trim();
    if (q.length < 2) return { results: [] };

    const rows = await this.prisma.user.findMany({
      where: {
        deletedAt: null,
        accountState: 'active',
        visibility: 'public',
        id: { not: userId },
        OR: [
          { fullName: { contains: q, mode: 'insensitive' } },
          { username: { contains: q, mode: 'insensitive' } },
        ],
      },
      orderBy: { fullName: 'asc' },
      take: SUGGEST_LIMIT,
      select: {
        username: true,
        fullName: true,
        avatarUrl: true,
        institution: { select: { name: true } },
      },
    });

    return {
      results: rows.map((row) => ({
        username: row.username,
        fullName: row.fullName,
        avatarUrl: row.avatarUrl,
        affiliation: row.institution?.name ?? null,
      })),
    };
  }

  /* ------------------------------------------------------------ helpers */

  /**
   * The sign-in email proves an organisation's or institution's verified
   * work domain, so an account bound to one may only move its email within
   * that domain - never to a free-mail or unrelated one. Individuals are
   * unaffected, and re-verifying the current address is not a move.
   *
   * Refused (403) when the account's organisation/institution has no
   * verified domain or has no domain on file at all: there is no safe
   * destination until the team verifies it, and the platform decision is
   * that the proof is protected, not that the UX is convenient.
   */
  private async assertWorkDomainChangeAllowed(
    userId: string,
    user: { accountType?: string },
    wanted: string,
  ): Promise<void> {
    const accountType = user.accountType;
    if (accountType !== 'organization' && accountType !== 'institution') return;

    const isOrg = accountType === 'organization';
    const membership = isOrg
      ? await this.prisma.orgMember.findFirst({
          where: { userId, status: 'active', role: 'admin' },
          select: { orgId: true },
        })
      : await this.prisma.institutionMember.findFirst({
          where: { userId, status: 'active', role: 'admin' },
          select: { institutionId: true },
        });

    if (!membership) {
      // A bound account with no active admin membership has no verified
      // work domain to move within; the proof stays put.
      throw new ForbiddenException(ACCOUNT_MESSAGES.WORK_DOMAIN_ONLY);
    }

    const row = isOrg
      ? await this.prisma.organization.findFirst({
          where: { id: (membership as { orgId: string }).orgId, deletedAt: null },
          select: { domain: true, verified: true },
        })
      : await this.prisma.institution.findFirst({
          where: { id: (membership as { institutionId: string }).institutionId, deletedAt: null },
          select: { domain: true, verified: true },
        });

    if (!row?.domain || !row.verified) {
      throw new ForbiddenException(ACCOUNT_MESSAGES.NO_VERIFIED_WORK_DOMAIN);
    }

    const wantedDomain = wanted.slice(wanted.lastIndexOf('@') + 1).toLowerCase();
    if (wantedDomain !== row.domain.trim().toLowerCase()) {
      throw new ForbiddenException(ACCOUNT_MESSAGES.WORK_DOMAIN_ONLY);
    }
  }

  private normalise(channel: ContactChannel, raw: string): string {
    if (channel === 'email') {
      const email = raw.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        throw new BadRequestException('Enter a valid email address.');
      }
      return email;
    }
    const phone = normalisePhone(raw);
    if (!phone) throw new BadRequestException(ACCOUNT_MESSAGES.BAD_PHONE);
    return phone;
  }

  private async assertFree(channel: ContactChannel, value: string) {
    const taken = await this.prisma.user.findFirst({
      where: channel === 'email' ? { email: value } : { phone: value },
      select: { id: true },
    });
    if (taken) {
      throw new ConflictException(
        channel === 'email' ? ACCOUNT_MESSAGES.EMAIL_IN_USE : ACCOUNT_MESSAGES.PHONE_IN_USE,
      );
    }
  }

  /** A wrong password counts against a short window; too many pause the checks. */
  async assertCurrentPassword(userId: string, hash: string, password: string) {
    const failsKey = passwordFailKey(userId);
    const fails = Number((await this.redis.get(failsKey)) ?? 0);
    if (fails >= PASSWORD_ATTEMPTS.MAX) {
      throw new HttpException(
        { statusCode: 429, message: ACCOUNT_MESSAGES.TOO_MANY_PASSWORD_ATTEMPTS },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    if (!(await bcrypt.compare(password, hash))) {
      if ((await this.redis.incr(failsKey)) === 1) {
        await this.redis.expire(failsKey, PASSWORD_ATTEMPTS.WINDOW_SECONDS);
      }
      throw new ForbiddenException(ACCOUNT_MESSAGES.WRONG_PASSWORD);
    }
    await this.redis.del(failsKey);
  }

  private async loadUser(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        firstName: true,
        email: true,
        phone: true,
        emailVerified: true,
        phoneVerified: true,
        passwordHash: true,
        accountType: true,
      },
    });
    if (!user) throw new NotFoundException('Account not found');
    return user;
  }

  private log(
    userId: string,
    action: AuditActionKind,
    ctx: RequestContext,
    newValue?: Record<string, unknown>,
  ) {
    return this.audit.logAction({
      actorId: userId,
      actorType: 'user',
      action,
      entityType: 'user',
      entityId: userId,
      newValue,
      sessionId: ctx.sessionId,
      ipAddress: ctx.ipAddress,
      userAgent: ctx.userAgent,
    });
  }
}
