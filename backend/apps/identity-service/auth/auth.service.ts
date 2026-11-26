import { Inject, Injectable } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import Redis from 'ioredis';

import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import { REDIS_CLIENT } from '../../../libs/cache/redis.constants';
import { RATE_LIMITS } from '../../../libs/rate-limit/rate-limit.constants';

/**
 * Compared against when the email is unknown so a missing account and a wrong
 * password take the same time - the response latency must not reveal which
 * emails exist. Any fixed valid bcrypt hash works; this one is for the literal
 * password "unused-password-for-timing" and is not a secret.
 */
const DUMMY_HASH =
  '$2b$10$G92u6SyUl3GLcsrGDG5We.g3zWbinQ5uR90aPe.sXWQH1aNhjgFB2';

/** The subset of the user row the login flow needs after verification. */
export interface VerifiedCredentials {
  userId: string;
  email: string;
  username: string;
  accountRole: string[];
  /** individual | organization | institution - which door may let them in. */
  accountType: string;
  /** For the OTP greeting on the two-step sign-in. */
  firstName: string | null;
}

/** Emails contain "@", usernames cannot (M2-4-04) - one field, two shapes. */
const identifierWhere = (identifier: string) =>
  identifier.includes('@')
    ? ({ email: identifier } as const)
    : ({ username: identifier } as const);

@Injectable()
export class AuthService {
  constructor(
    @Inject(REDIS_CLIENT)
    private readonly redis: Redis,
    private readonly prisma: PrismaService,
  ) {}

  /**
   * TC_AUTH_006: email-or-username + password -> the user, or null.
   *
   * Every failure mode returns the same null - unknown identifier, wrong
   * password, OAuth-only account (no password hash) and account not active
   * yet - so the controller can send one generic 401 and never hints which
   * half was wrong.
   */
  async validateCredentials(
    identifier: string,
    password: string,
  ): Promise<VerifiedCredentials | null> {
    const user = await this.prisma.user.findUnique({
      where: identifierWhere(identifier),
    });

    const matches = await bcrypt.compare(
      password,
      user?.passwordHash ?? DUMMY_HASH,
    );

    if (!matches || !user?.passwordHash) return null;
    // TC_AUTH_004: a College/Corporate admin cannot get in before approval.
    if (user.accountState !== 'active') return null;

    return {
      userId: user.id,
      email: user.email,
      username: user.username,
      accountRole: user.accountRole,
      accountType: user.accountType,
      firstName: user.firstName ?? null,
    };
  }

  /**
   * GET /me profile. Explicit select: passwordHash, oauthSub and institution
   * internals must never leave the server - the controller reduces the hash to
   * a hasPassword boolean and returns only public account fields.
   */
  async findUserProfile(userId: string) {
    return this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        fullName: true,
        email: true,
        phone: true,
        accountRole: true,
        accountState: true,
        emailVerified: true,
        verificationBadge: true,
        phoneVerified: true,
        accountType: true,
        authProvider: true,
        // Read only to tell the client whether a password is set. The hash
        // itself is never returned - the controller reduces it to a boolean.
        passwordHash: true,
        createdAt: true,
        dateOfBirth: true,
      },
    });
  }

  /** First name for the OTP email greeting. Null when no account uses this email. */
  async findFirstNameByEmail(email: string): Promise<string | null> {
    const user = await this.prisma.user.findUnique({
      where: { email },
      select: { firstName: true },
    });

    return user?.firstName ?? null;
  }

  /**
   * Account id for a login identifier (email or username), or null. Used only
   * to attribute a *failed* sign-in in the audit trail; callers must not
   * reveal the result to clients.
   */
  async findUserIdByIdentifier(identifier: string): Promise<string | null> {
    const user = await this.prisma.user.findUnique({
      where: identifierWhere(identifier),
      select: { id: true },
    });

    return user?.id ?? null;
  }

  /** A successful login wipes the failure window so the next typo starts fresh. */
  async clearFailedLogin(identifier: string) {
    await this.redis.del(`rate:failed-login:${identifier}`);
  }

  async recordFailedLogin(identifier: string) {
    const key = `rate:failed-login:${identifier}`;

    const count = await this.redis.incr(key);

    if (count === 1) {
      await this.redis.expire(key, RATE_LIMITS.FAILED_LOGIN.windowSeconds);
    }

    const ttl = await this.redis.ttl(key);

    return {
      locked: count >= RATE_LIMITS.FAILED_LOGIN.maxAttempts,
      count,
      retryAfter: Math.max(ttl, 1),
    };
  }

  async isLoginLocked(identifier: string) {
    const key = `rate:failed-login:${identifier}`;

    const count = await this.redis.get(key);

    if (!count) {
      return {
        locked: false,
        retryAfter: 0,
      };
    }

    const retryAfter = await this.redis.ttl(key);

    return {
      locked: Number(count) >= RATE_LIMITS.FAILED_LOGIN.maxAttempts,
      retryAfter: Math.max(retryAfter, 1),
    };
  }
}
