import { ConflictException, Injectable, Logger } from '@nestjs/common';
import { hash } from 'bcryptjs';

import { AuditService } from '../../audit/audit.service';
import { Prisma } from '../../generated/prisma/client';
import { OtpService } from '../../otp/otp.service';
import { PrismaService } from '../../prisma/prisma.service';
import type { RegisterDto } from '../dto/register.dto';
import {
  ACCOUNT_STATES,
  BCRYPT_COST,
  INDIA_COUNTRY_CODE,
  REGISTRATION_MESSAGES,
  splitFullName,
  stateAfterEmailVerified,
} from './registration.constants';

export interface RequestContext {
  ipAddress?: string;
  userAgent?: string;
}

export interface RegistrationResult {
  userId: string;
  /** 'failed' means the account exists but the user must use Resend. */
  verification: 'sent' | 'failed';
}

const isUniqueViolation = (error: unknown): boolean =>
  error instanceof Prisma.PrismaClientKnownRequestError &&
  error.code === 'P2002';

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
  ) {}

  async register(
    dto: RegisterDto,
    context: RequestContext = {},
  ): Promise<RegistrationResult> {
    const passwordHash = await hash(dto.password, BCRYPT_COST);
    const phone = `${INDIA_COUNTRY_CODE}${dto.mobile}`;
    const { firstName, lastName } = splitFullName(dto.fullName);

    let userId: string;
    try {
      // One transaction: a users row never exists without its audit event.
      userId = await this.prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            fullName: dto.fullName,
            firstName,
            lastName,
            email: dto.email,
            authProvider: 'email',
            passwordHash,
            accountRole: dto.accountRole,
            accountState: ACCOUNT_STATES.PENDING_VERIFICATION,
            phone,
            // acceptTerms is validated true by RegisterDto, so reaching here means consent.
            consentAt: new Date(),
          },
          select: { id: true },
        });

        await this.audit.logAction(
          {
            actorId: user.id,
            actorType: 'user',
            action: 'register',
            entityType: 'user',
            entityId: user.id,
            newValue: {
              email: dto.email,
              accountRole: dto.accountRole,
              accountState: ACCOUNT_STATES.PENDING_VERIFICATION,
              termsAccepted: true,
            },
            ipAddress: context.ipAddress,
            userAgent: context.userAgent,
          },
          tx,
        );

        return user.id;
      });
    } catch (error) {
      // The unique index on users.email is the guard, so two simultaneous
      // sign-ups with one address still produce exactly one row.
      if (isUniqueViolation(error)) {
        throw new ConflictException(REGISTRATION_MESSAGES.DUPLICATE_EMAIL);
      }
      throw error;
    }

    return {
      userId,
      verification: await this.sendVerificationCode(
        userId,
        dto.email,
        phone,
        firstName,
      ),
    };
  }

  /**
   * Call after OtpService has verified the code. Returns the account's state,
   * or null when no account uses this email.
   */
  async completeEmailVerification(
    email: string,
  ): Promise<{ accountState: string } | null> {
    const user = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true, accountRole: true, accountState: true },
    });
    if (!user) return null;
    if (user.accountState !== ACCOUNT_STATES.PENDING_VERIFICATION) {
      return { accountState: user.accountState };
    }

    const accountState = stateAfterEmailVerified(user.accountRole);
    // Matching on the current state makes a concurrent second verify a no-op
    // instead of a second transition.
    await this.prisma.user.updateMany({
      where: { id: user.id, accountState: ACCOUNT_STATES.PENDING_VERIFICATION },
      data: { emailVerified: true, accountState },
    });

    return { accountState };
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
