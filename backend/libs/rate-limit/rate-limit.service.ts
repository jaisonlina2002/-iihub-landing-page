import { Inject, Injectable, Logger } from '@nestjs/common';
import Redis from 'ioredis';

import { REDIS_CLIENT } from '../cache/redis.constants';
import { randomUUID } from 'node:crypto';

import { INVITATION_WINDOW_SECONDS, RATE_LIMITS, WEEKLY_INVITATION_LIMIT } from './rate-limit.constants';

interface WindowLimit {
  maxAttempts: number;
  windowSeconds: number;
}

@Injectable()
export class RateLimitService {
  private readonly logger = new Logger(RateLimitService.name);
  private readonly benchmarkRateLimitMax =
    process.env.NODE_ENV !== 'production' && process.env.BENCHMARK_RATE_LIMIT_MAX
      ? Number(process.env.BENCHMARK_RATE_LIMIT_MAX)
      : undefined;

  constructor(
    @Inject(REDIS_CLIENT)
    private readonly redis: Redis,
  ) {
    if (
      this.benchmarkRateLimitMax &&
      Number.isFinite(this.benchmarkRateLimitMax) &&
      this.benchmarkRateLimitMax > 0
    ) {
      this.logger.warn(
        `BENCHMARK_RATE_LIMIT_MAX=${this.benchmarkRateLimitMax} active (rate limits raised for benchmark)`,
      );
    }
  }

  async checkLimit(
    key: string,
    maxAttempts: number,
    windowSeconds: number,
  ): Promise<{
    allowed: boolean;
    retryAfter: number;
    count: number;
  }> {
    const count = await this.redis.incr(key);

    if (count === 1) {
      await this.redis.expire(key, windowSeconds);
    }

    const ttl = await this.redis.ttl(key);

    return {
      allowed: count <= maxAttempts,
      retryAfter: Math.max(ttl, 1),
      count,
    };
  }

  private check(key: string, limit: WindowLimit) {
    const maxAttempts =
      this.benchmarkRateLimitMax &&
      Number.isFinite(this.benchmarkRateLimitMax) &&
      this.benchmarkRateLimitMax > 0
        ? Math.max(limit.maxAttempts, this.benchmarkRateLimitMax)
        : limit.maxAttempts;
    return this.checkLimit(key, maxAttempts, limit.windowSeconds);
  }

  /**
   * Sign-in is limited twice: per account (the real brute-force control) and
   * per IP (a loose wall so one machine cannot hammer hundreds of accounts).
   * The per-account bucket is what makes a campus safe - 800 students sharing
   * one NAT address no longer share one budget of five attempts a minute.
   *
   * The account bucket is checked first so a locked-out account never consumes
   * the IP budget, and a blocked IP never hides which account was targeted.
   */
  async checkLogin(identifier: string, ip: string) {
    const byAccount = await this.check(
      `rate:login:${identifier}`,
      RATE_LIMITS.LOGIN,
    );
    if (!byAccount.allowed) return byAccount;

    return this.check(`rate:login-ip:${ip}`, RATE_LIMITS.LOGIN_IP);
  }

  /**
   * OTP requests are limited per destination (the address receiving the code)
   * and then per IP. Per-identifier is what stops a mailbox being bombed; the
   * IP wall is only there to slow a single source enumerating many addresses.
   */
  async checkOtp(identifier: string, ip: string) {
    const byIdentifier = await this.check(
      `rate:otp:${identifier}`,
      RATE_LIMITS.OTP,
    );
    if (!byIdentifier.allowed) return byIdentifier;

    return this.check(`rate:otp-ip:${ip}`, RATE_LIMITS.OTP_IP);
  }

  /**
   * Registration is limited per email address - one address cannot create
   * accounts in a loop - and per IP with a ceiling sized for a whole campus
   * signing up at once.
   */
  async checkRegistration(email: string, ip: string) {
    const byEmail = await this.check(
      `rate:registration:${email}`,
      RATE_LIMITS.REGISTRATION,
    );
    if (!byEmail.allowed) return byEmail;

    return this.check(`rate:registration-ip:${ip}`, RATE_LIMITS.REGISTRATION_IP);
  }

  async checkOauth(ip: string) {
    return this.check(`rate:oauth:${ip}`, RATE_LIMITS.OAUTH);
  }

  async checkFailedLogin(identifier: string) {
    return this.check(
      `rate:failed-login:${identifier}`,
      RATE_LIMITS.FAILED_LOGIN,
    );
  }

  /** Authenticated traffic, keyed by the person. The campus IP is irrelevant. */
  async checkUser(userId: string) {
    return this.check(`rate:user:${userId}`, RATE_LIMITS.USER);
  }

  /** Connection requests: a burst guard per person (10 a second) plus a loose per-IP tripwire. */
  async checkConnectionRequest(userId: string, ip: string) {
    const user = await this.check(`rate:conn-request:${userId}`, RATE_LIMITS.CONNECTION_REQUEST);
    if (!user.allowed) return user;
    return this.check(`rate:conn-request-ip:${ip}`, RATE_LIMITS.CONNECTION_REQUEST_IP);
  }

  /**
   * The weekly invitation limit (LinkedIn-style): how many invitations the person
   * sent in the last 7 days, rolling. Each sent invitation is one member of a sorted
   * set scored by its time, so the window slides exactly and the set holds at most
   * WEEKLY_INVITATION_LIMIT members. When the limit is reached, `resetAt` is when the
   * oldest invitation leaves the window.
   */
  async invitationAllowance(userId: string, now = Date.now()): Promise<{ allowed: boolean; retryAfter: number; resetAt: Date | null }> {
    const key = `invites:${userId}`;
    await this.redis.zremrangebyscore(key, 0, now - INVITATION_WINDOW_SECONDS * 1000);
    const sent = await this.redis.zcard(key);
    if (sent < WEEKLY_INVITATION_LIMIT) return { allowed: true, retryAfter: 0, resetAt: null };
    const [, oldest] = await this.redis.zrange(key, '0', '0', 'WITHSCORES');
    const reset = Number(oldest ?? now) + INVITATION_WINDOW_SECONDS * 1000;
    return { allowed: false, retryAfter: Math.max(1, Math.ceil((reset - now) / 1000)), resetAt: new Date(reset) };
  }

  /** Counts one sent invitation towards the weekly limit. */
  async recordInvitation(userId: string, now = Date.now()): Promise<void> {
    const key = `invites:${userId}`;
    await this.redis.zadd(key, now, `${now}:${randomUUID()}`);
    await this.redis.expire(key, INVITATION_WINDOW_SECONDS);
  }

  /** Search and typeahead, keyed by the person (120/min). */
  async checkSearch(userId: string) {
    return this.check(`rate:search:${userId}`, RATE_LIMITS.SEARCH);
  }

  /** Full search results: per user when signed in, per IP when signed out. */
  async checkSearchResults(userId: string | null | undefined, ip: string) {
    if (userId) return this.check(`rate:search-results:${userId}`, RATE_LIMITS.SEARCH_RESULTS);
    return this.check(`rate:search-results-ip:${ip}`, RATE_LIMITS.SEARCH_RESULTS_IP);
  }

  /** Typeahead: looser than full search. Per user when signed in, per IP when signed out. */
  async checkSearchSuggest(userId: string | null | undefined, ip: string) {
    if (userId) return this.check(`rate:search-suggest:${userId}`, RATE_LIMITS.SEARCH_SUGGEST);
    return this.check(`rate:search-suggest-ip:${ip}`, RATE_LIMITS.SEARCH_SUGGEST_IP);
  }

  /** Attachment uploads, keyed by the person: 20 a minute and 200 a day. */
  async checkUpload(userId: string) {
    const minute = await this.check(`rate:upload:${userId}`, RATE_LIMITS.UPLOAD);
    if (!minute.allowed) return minute;
    return this.check(`rate:upload-day:${userId}`, RATE_LIMITS.UPLOAD_DAY);
  }

  /** Document access requests, keyed by the person (10/hour). */
  async checkDocumentAccessRequest(userId: string) {
    return this.check(`rate:doc-access-request:${userId}`, RATE_LIMITS.DOCUMENT_ACCESS_REQUEST);
  }

  /** NDA signings, keyed by the person (same class as document requests). */
  async checkNdaSign(userId: string) {
    return this.check(`rate:nda-sign:${userId}`, RATE_LIMITS.DOCUMENT_ACCESS_REQUEST);
  }

  /** Watermarked document downloads, keyed by the person (20 per 10 minutes). */
  async checkDocumentDownload(userId: string) {
    return this.check(`rate:doc-download:${userId}`, RATE_LIMITS.DOCUMENT_DOWNLOAD);
  }

  /** Notification list, keyed by the person (30/min). */
  async checkNotificationList(userId: string) {
    return this.check(`rate:notif-list:${userId}`, RATE_LIMITS.NOTIFICATION_LIST);
  }

  /** Unsubscribe link (E.1): per-IP, unauthenticated. */
  async checkUnsubscribe(ip: string) {
    return this.check(`rate:unsubscribe:${ip}`, RATE_LIMITS.UNSUBSCRIBE);
  }

  /** Coarse flood tripwire on authenticated traffic, per IP. Not a control. */
  async checkIpCeiling(ip: string) {
    return this.check(`rate:ip-ceiling:${ip}`, RATE_LIMITS.IP_CEILING);
  }

  /** The anonymous floor: routes with no identity and no bucket of their own. */
  async checkGlobal(ip: string) {
    return this.check(`rate:global:${ip}`, RATE_LIMITS.GLOBAL);
  }
}
