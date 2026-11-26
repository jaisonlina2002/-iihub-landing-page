import { ConflictException, Injectable, Logger, Optional } from '@nestjs/common';
import { hash } from 'bcryptjs';

import { AuditService } from '../../../../libs/audit/audit.service';
import { Prisma } from '../../../../libs/database/generated/prisma/client';
import { OtpService } from '../../otp/otp.service';
import { DomainVerificationService } from '../../emails/domain-verification.service';
import { emailProvedAsSecondary } from '../../emails/email-ownership';
import { PrismaService } from '../../../../libs/database/postgres/prisma.service';
import { grantSignupCredits } from '../../../feed-service/posts/signup-credits';
import { EventOutboxService } from '../../../../libs/events/event-outbox.service';
import { SUBJECT_INSTITUTION, SUBJECT_ORG, SUBJECT_USER } from '../../../../libs/contracts/events';
import type { RegisterDto } from '../dto/register.dto';
import {
  ACCOUNT_STATES,
  BCRYPT_COST,
  INDIA_COUNTRY_CODE,
  REGISTRATION_MESSAGES,
  composeFullName,
  TERMS_VERSION,
} from './registration.constants';

export interface RequestContext {
  ipAddress?: string;
  userAgent?: string;
  /**
   * The device cookie the browser sent (M2-6-12A). A sign-in that carries one
   * is from a device this person has used before, so it does not raise the
   * new-device alert.
   */
  deviceCookie?: string;
}

export interface RegistrationResult {
  userId: string;
  /** 'failed' means the account exists but the user must use Resend. */
  verification: 'sent' | 'failed';
}

const isUniqueViolation = (
  error: unknown,
  field: 'email' | 'phone' | 'username',
): boolean =>
  error instanceof Prisma.PrismaClientKnownRequestError &&
  error.code === 'P2002' &&
  // Classic engine: meta.target = ['email']; the pg driver adapter
  // (@prisma/adapter-pg) instead nests the constraint name in
  // meta.driverAdapterError.constraint.index = 'users_email_key'.
  JSON.stringify(error.meta ?? {}).includes(field);

/** Emails contain "@", usernames cannot (M2-4-04). */
const identifierWhere = (identifier: string) =>
  identifier.includes('@')
    ? ({ email: identifier } as const)
    : ({ username: identifier } as const);

/**
 * Builds the account handle from the sign-up name. One helper, called from
 * register() inside the transaction with a "candidate already taken" check;
 * M2-4-03 owns everything else about sign-up and will refine it.
 *
 * The rule mirrors the backfill in migration 20261013174536
 * (sprint4_foundation_schema) byte for byte: first.last, lower-case, keep
 * only a-z 0-9 . _, prefix "u" when it would not start with a letter, pad
 * with "0" to at least 3 characters, cut to 30, then append 2, 3, ... while
 * the candidate is taken. The DB CHECK is ^[a-z][a-z0-9._]{2,29}$.
 */
export async function generateUsername(
  firstName: string,
  lastName: string | null | undefined,
  isTaken: (candidate: string) => Promise<boolean>,
): Promise<string> {
  let base = `${firstName}${lastName ? `.${lastName}` : ''}`
    .toLowerCase()
    .replace(/[^a-z0-9._]/g, '');
  if (!/^[a-z]/.test(base)) base = `u${base}`;
  while (base.length < 3) base += '0';
  base = base.slice(0, 30);

  let candidate = base;
  for (let suffix = 2; await isTaken(candidate); suffix += 1) {
    candidate = `${base.slice(0, 30 - String(suffix).length)}${suffix}`;
  }
  return candidate;
}

/**
 * Creates the users row on sign-up and advances it once the email is
 * verified. CPaaS only delivers and checks the code; this row is what
 * everything downstream reads.
 */
@Injectable()
export class RegistrationService {
  private readonly logger = new Logger(RegistrationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly otp: OtpService,
    @Optional() private readonly events?: EventOutboxService,
    @Optional() private readonly badges?: DomainVerificationService,
  ) {}

  async register(
    dto: RegisterDto,
    context: RequestContext = {},
  ): Promise<RegistrationResult> {
    // An address someone has proved as their secondary email is taken.
    if (await emailProvedAsSecondary(this.prisma, dto.email)) {
      throw new ConflictException(REGISTRATION_MESSAGES.DUPLICATE_EMAIL);
    }
    const passwordHash = await hash(dto.password, BCRYPT_COST);
    const phone = `${INDIA_COUNTRY_CODE}${dto.mobile}`;
    const fullName = composeFullName(dto.firstName, dto.lastName);

    let userId: string;
    for (let attempt = 1; ; attempt += 1) {
      try {
        // One transaction: a users row never exists without its audit event.
        userId = await this.prisma.$transaction(async (tx) => {
        // users.username is NOT NULL and unique (M2-4-01), so the handle is
        // generated against the same transaction that inserts the row.
        const username = await generateUsername(
          dto.firstName,
          dto.lastName ?? null,
          async (candidate) =>
            Boolean(
              await tx.user.findFirst({
                where: { username: candidate },
                select: { id: true },
              }),
            ),
        );

        const user = await tx.user.create({
          data: {
            fullName,
            firstName: dto.firstName,
            lastName: dto.lastName ?? null,
            username,
            email: dto.email,
            authProvider: 'email',
            passwordHash,
            // Personas are chosen later in profile setup (M2-4-05); sign-up
            // accepts no accountRole at all (M2-4-03).
            accountRole: [],
            accountType: 'individual',
            accountState: ACCOUNT_STATES.PENDING_VERIFICATION,
            phone,
            // acceptTerms is validated true by RegisterDto, so reaching here means consent.
            consentAt: new Date(),
            termsVersion: TERMS_VERSION,
          },
          select: { id: true },
        });

        // Staging only (SIGNUP_CREDITS): starter credits, in the same transaction.
        await grantSignupCredits(tx, user.id);

        await this.audit.logAction(
          {
            actorId: user.id,
            actorType: 'user',
            action: 'register',
            entityType: 'user',
            entityId: user.id,
            newValue: {
              email: dto.email,
              accountState: ACCOUNT_STATES.PENDING_VERIFICATION,
              termsAccepted: true,
              termsVersion: TERMS_VERSION,
            },
            ipAddress: context.ipAddress,
            userAgent: context.userAgent,
          },
          tx,
        );

        return user.id;
        // Generous timeout: in CI the whole Jest suite shares one Postgres,
        // and a contended interactive transaction must not fail the sign-up.
        // 60s, not 15s: bcrypt + audit inside the transaction can legitimately
        // pass 15s when the database is slow (the suite budgets 120s per test).
      }, { timeout: 60_000 });
        break;
      } catch (error) {
        // users.email and users.phone are both unique, so each pair gets its
        // own conflict message - and two simultaneous sign-ups with one address
        // still produce exactly one row.
        if (isUniqueViolation(error, 'phone')) {
          throw new ConflictException(REGISTRATION_MESSAGES.DUPLICATE_MOBILE);
        }
        if (isUniqueViolation(error, 'email')) {
          throw new ConflictException(REGISTRATION_MESSAGES.DUPLICATE_EMAIL);
        }
        // Parallel sign-ups with the same name can pick the same handle
        // inside concurrent transactions; the loser regenerates against the
        // now-committed row and tries again.
        if (isUniqueViolation(error, 'username') && attempt < 3) {
          continue;
        }
        throw error;
      }
    }

    return {
      userId,
      verification: await this.sendVerificationCode(
        userId,
        dto.email,
        phone,
        dto.firstName,
      ),
    };
  }

  /**
   * Call after OtpService has verified the code. A pending account becomes
   * active; the returned id/email/accountRole let the controller create the
   * session in the same step. Returns null when no account uses this email.
   *
   * Organisation admins (M2-4-06): the code went to an address on the
   * organisation's own domain, so a correct code is the domain proof - the
   * organisation moves pending_approval -> approved in the same transaction
   * and the admin is signed in like an individual.
   */
  async completeEmailVerification(
    email: string,
  ): Promise<
    { id: string; email: string; accountRole: string[]; accountState: string } | null
  > {
    const user = await this.prisma.user.findUnique({
      where: { email },
      select: {
        id: true,
        email: true,
        accountRole: true,
        accountState: true,
        accountType: true,
      },
    });
    if (!user) return null;
    const result = {
      id: user.id,
      email: user.email,
      accountRole: user.accountRole,
      accountState: user.accountState,
    };
    if (user.accountState !== ACCOUNT_STATES.PENDING_VERIFICATION) {
      return result;
    }

    await this.prisma.$transaction(async (tx) => {
      // Matching on the current state makes a concurrent second verify a
      // no-op instead of a second transition.
      const moved = await tx.user.updateMany({
        where: { id: user.id, accountState: ACCOUNT_STATES.PENDING_VERIFICATION },
        data: { emailVerified: true, accountState: ACCOUNT_STATES.ACTIVE },
      });
      if (moved.count === 0) return;
      await this.events?.add({ subject: SUBJECT_USER, payload: { userId: user.id } }, tx);
      if (user.accountType === 'institution') {
        await this.approveInstitution(tx, user.id);
        return;
      }
      if (user.accountType !== 'organization') return;

      const membership = await tx.orgMember.findFirst({
        where: { userId: user.id, status: 'active', role: 'admin' },
        select: { orgId: true },
      });
      if (!membership) return;
      const approved = await tx.organization.updateMany({
        where: { id: membership.orgId, status: 'pending_approval' },
        data: { status: 'approved' },
      });
      if (approved.count === 0) return;
      await this.events?.add({ subject: SUBJECT_ORG, payload: { organizationId: membership.orgId } }, tx);
      await this.audit.logAction(
        {
          actorId: user.id,
          actorType: 'user',
          action: 'org_domain_verified',
          entityType: 'organization',
          entityId: membership.orgId,
          oldValue: { status: 'pending_approval' },
          newValue: { status: 'approved', verifiedBy: 'work_email_code' },
        },
        tx,
      );
    });

    // The code proved the address: on a work domain it earns the tick.
    await this.badges?.evaluate(user.id, 'email_verified');
    return { ...result, accountState: ACCOUNT_STATES.ACTIVE };
  }

  /** The institution twin of the organisation approval above (M2-5-02). */
  private async approveInstitution(
    tx: Prisma.TransactionClient,
    userId: string,
  ): Promise<void> {
    const membership = await tx.institutionMember.findFirst({
      where: { userId, status: 'active', role: 'admin' },
      select: { institutionId: true },
    });
    if (!membership) return;
    const approved = await tx.institution.updateMany({
      where: { institutionId: membership.institutionId, status: 'pending_approval' },
      data: { status: 'approved' },
    });
    if (approved.count === 0) return;
    await this.events?.add({ subject: SUBJECT_INSTITUTION, payload: { institutionId: membership.institutionId } }, tx);
    await this.audit.logAction(
      {
        actorId: userId,
        actorType: 'user',
        action: 'org_domain_verified',
        entityType: 'institution',
        entityId: membership.institutionId,
        oldValue: { status: 'pending_approval' },
        newValue: { status: 'approved', verifiedBy: 'work_email_code' },
      },
      tx,
    );
  }

  /**
   * M2-4-04: the account behind a forgot-password identifier (email or
   * username), with only the fields the reset flow needs. Null when nothing
   * uses it - the controller must answer identically either way.
   */
  async findAccountForReset(
    identifier: string,
  ): Promise<{ id: string; email: string; firstName: string } | null> {
    const user = await this.prisma.user.findUnique({
      where: identifierWhere(identifier),
      select: { id: true, email: true, firstName: true },
    });

    return user;
  }

  /** The email a reset code is keyed by, or null for an unknown identifier. */
  async emailForResetIdentifier(identifier: string): Promise<string | null> {
    const user = await this.prisma.user.findUnique({
      where: identifierWhere(identifier),
      select: { email: true },
    });

    return user?.email ?? null;
  }

  /**
   * M2-4-04 / TC_AUTH_016: the verified code's last step - new password hash,
   * and the audit row in the same transaction. Ending the sessions is the
   * controller's job (it owns SessionService).
   */
  async completePasswordReset(
    email: string,
    newPassword: string,
    context: RequestContext = {},
  ): Promise<{ id: string }> {
    const passwordHash = await hash(newPassword, BCRYPT_COST);

    return this.prisma.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { email },
        data: { passwordHash },
        select: { id: true },
      });

      await this.audit.logAction(
        {
          actorId: user.id,
          actorType: 'user',
          action: 'password_reset',
          entityType: 'user',
          entityId: user.id,
          newValue: { passwordChanged: true },
          ipAddress: context.ipAddress,
          userAgent: context.userAgent,
        },
        tx,
      );

      return user;
    });
  }

  /**
   * The row is already committed, so a delivery failure must not fail the
   * request - the user would retry and get 409. Report it and let them Resend.
   */
  private async sendVerificationCode(
    userId: string,
    email: string,
    phone: string,
    greetingName: string,
  ): Promise<RegistrationResult['verification']> {
    try {
      await this.otp.issue(email, { mobile: phone, name: greetingName });
      return 'sent';
    } catch (error) {
      this.logger.error(
        `Verification code for new user ${userId} could not be sent: ${(error as Error).message}`,
      );
      return 'failed';
    }
  }
}
