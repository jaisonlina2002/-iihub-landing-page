import {
  ConflictException,
  Inject,
  Injectable,
  Logger,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';

import { AuditService } from '../../../../libs/audit/audit.service';
import { Prisma } from '../../../../libs/database/generated/prisma/client';
import { PrismaService } from '../../../../libs/database/postgres/prisma.service';
import { EventOutboxService } from '../../../../libs/events/event-outbox.service';
import { SUBJECT_USER } from '../../../../libs/contracts/events';
import { grantSignupCredits } from '../../../feed-service/posts/signup-credits';
import {
  ACCOUNT_STATES,
  INDIA_COUNTRY_CODE,
  REGISTRATION_MESSAGES,
  TERMS_VERSION,
} from '../registration/registration.constants';
import { generateUsername, type RequestContext } from '../registration/registration.service';
import type { CreatedSession } from '../session/session.types';
import { SessionService } from '../session/session.service';
import { SessionEvictionNotifier } from '../session/session-eviction.notifier';
import { SignInDeviceService } from '../session/sign-in-device.service';
import type { GoogleConfirmDto } from './dto/google-confirm.dto';
import type { GoogleOAuthClient, GoogleProfile } from './google-oauth.client';
import { GoogleSessionStore } from './google-session.store';
import { DomainVerificationService } from '../../emails/domain-verification.service';
import { emailProvedAsSecondary } from '../../emails/email-ownership';
import { GOOGLE_MESSAGES, GOOGLE_OAUTH_CLIENT, type GoogleFailureReason } from './google.constants';
import { readGoogleConfig } from './google.config';
import { codeChallengeFor, newCodeVerifier, newState } from './pkce.util';

export type CallbackOutcome =
  | { kind: 'signed_in'; tokens: CreatedSession }
  | { kind: 'needs_confirm'; ticket: string; profile: GoogleProfile }
  | { kind: 'failed'; reason: GoogleFailureReason };

const isUniqueViolation = (
  error: unknown,
  field: 'email' | 'phone' | 'username' | 'oauth_sub',
): boolean =>
  error instanceof Prisma.PrismaClientKnownRequestError &&
  error.code === 'P2002' &&
  // Same handling as the other sign-up services: classic engine puts the
  // column in meta.target, the pg driver adapter in the constraint name.
  JSON.stringify(error.meta ?? {}).includes(field);

/**
 * M2-4-07: Google sign-in for individuals.
 *
 * Our own authorization-code flow with `state` and PKCE. A verified Google
 * email signs the person in; the same verified email as an existing account
 * links Google to it (never a duplicate); a new person confirms their details
 * first and is then created already verified and active. Organisations and
 * institutions use email only, and an unverified Google email is refused.
 * Every attempt is written to the audit trail.
 */
@Injectable()
export class GoogleAuthService {
  private readonly logger = new Logger(GoogleAuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly sessions: SessionService,
    private readonly signInDevice: SignInDeviceService,
    private readonly evictions: SessionEvictionNotifier,
    private readonly store: GoogleSessionStore,
    @Inject(GOOGLE_OAUTH_CLIENT) private readonly client: GoogleOAuthClient,
    @Optional() private readonly events?: EventOutboxService,
    @Optional() private readonly badges?: DomainVerificationService,
  ) {}

  get webAppUrl(): string {
    return readGoogleConfig().webAppUrl;
  }

  /** The Google URL to send the browser to, plus the `state` to bind to it. */
  async start(rememberMe = false): Promise<{ url: string; state: string } | null> {
    if (!readGoogleConfig().configured) return null;
    const state = newState();
    const codeVerifier = newCodeVerifier();
    await this.store.saveState(state, codeVerifier, rememberMe);
    return {
      url: this.client.authorizationUrl({ state, codeChallenge: codeChallengeFor(codeVerifier) }),
      state,
    };
  }

  async handleCallback(
    query: { code?: string; state?: string; error?: string },
    cookieState: string | undefined,
    context: RequestContext = {},
  ): Promise<CallbackOutcome> {
    if (query.error) {
      return this.fail(query.error === 'access_denied' ? 'cancelled' : 'google_error', context);
    }
    if (!query.code || !query.state || !cookieState || cookieState !== query.state) {
      return this.fail('state_invalid', context);
    }
    // One use only: a replayed callback URL finds nothing here.
    const consumed = await this.store.consumeState(query.state);
    if (!consumed) return this.fail('state_invalid', context);
    const { codeVerifier, rememberMe } = consumed;

    let profile: GoogleProfile;
    try {
      const { accessToken } = await this.client.exchangeCode({ code: query.code, codeVerifier });
      profile = await this.client.fetchProfile(accessToken);
    } catch (error) {
      this.logger.error(`Google sign-in could not be completed: ${(error as Error).message}`);
      return this.fail('exchange_failed', context);
    }

    if (!profile.emailVerified) return this.fail('unverified_email', context);

    // 1) Google account seen before.
    const bySub = await this.prisma.user.findUnique({
      where: { oauthSub: profile.sub },
      select: { id: true, accountType: true, accountState: true, deletedAt: true },
    });
    if (bySub) {
      if (bySub.deletedAt || bySub.accountState !== ACCOUNT_STATES.ACTIVE) {
        return this.fail('account_inactive', context, bySub.id);
      }
      if (bySub.accountType !== 'individual') {
        return this.fail('individuals_only', context, bySub.id);
      }
      return { kind: 'signed_in', tokens: await this.signIn(bySub.id, context, rememberMe) };
    }

    // 2) Same verified email as an existing account: link, never duplicate.
    const byEmail = await this.prisma.user.findUnique({
      where: { email: profile.email },
      select: {
        id: true,
        accountType: true,
        accountState: true,
        deletedAt: true,
        oauthSub: true,
        avatarUrl: true,
      },
    });
    if (byEmail) {
      if (byEmail.accountType !== 'individual') {
        return this.fail('individuals_only', context, byEmail.id);
      }
      const usable =
        !byEmail.deletedAt &&
        (byEmail.accountState === ACCOUNT_STATES.ACTIVE ||
          byEmail.accountState === ACCOUNT_STATES.PENDING_VERIFICATION);
      if (!usable) return this.fail('account_inactive', context, byEmail.id);
      if (byEmail.oauthSub && byEmail.oauthSub !== profile.sub) {
        return this.fail('account_conflict', context, byEmail.id);
      }
      const wasPending = byEmail.accountState === ACCOUNT_STATES.PENDING_VERIFICATION;
      try {
        const data = {
          oauthSub: profile.sub,
          emailVerified: true,
          accountState: ACCOUNT_STATES.ACTIVE,
          avatarUrl: byEmail.avatarUrl ?? profile.picture ?? null,
          // An account still waiting for its email code may have been
          // registered by someone else with a password of their choosing.
          // Google has now proved who owns the address, so that password is
          // dropped rather than left able to sign in.
          ...(wasPending ? { passwordHash: null } : {}),
        };
        await this.prisma.$transaction(async (tx) => {
          await tx.user.update({ where: { id: byEmail.id }, data });
          await this.events?.add({ subject: SUBJECT_USER, payload: { userId: byEmail.id } }, tx);
        });
      } catch (error) {
        if (isUniqueViolation(error, 'oauth_sub')) {
          return this.fail('account_conflict', context, byEmail.id);
        }
        throw error;
      }
      await this.audit.logAction({
        actorId: byEmail.id,
        actorType: 'user',
        action: 'google_link',
        entityType: 'user',
        entityId: byEmail.id,
        newValue: { provider: 'google', activatedPendingAccount: wasPending },
        ipAddress: context.ipAddress,
        userAgent: context.userAgent,
      });
      return { kind: 'signed_in', tokens: await this.signIn(byEmail.id, context, rememberMe) };
    }

    // 3) A new person: hold the Google profile until they confirm their details.
    const ticket = await this.store.savePending(profile, rememberMe);
    return { kind: 'needs_confirm', ticket, profile };
  }

  /** What the confirm screen shows (read-only): proven by Google, held by us. */
  async pendingProfile(ticket: string | undefined): Promise<GoogleProfile> {
    const profile = ticket ? await this.store.getPending(ticket) : null;
    if (!profile) throw new UnauthorizedException(GOOGLE_MESSAGES.PENDING_MISSING);
    return profile;
  }

  /** Creates the account for a first-time Google user and signs them in. */
  async confirm(
    ticket: string | undefined,
    dto: GoogleConfirmDto,
    context: RequestContext = {},
  ): Promise<CreatedSession> {
    const pending = ticket ? await this.store.getPending(ticket) : null;
    if (!pending) throw new UnauthorizedException(GOOGLE_MESSAGES.PENDING_MISSING);
    const userId = await this.createAccount(pending, dto, context);
    await this.store.deletePending(ticket as string);
    return this.signIn(userId, context, pending.rememberMe === true);
  }

  private async createAccount(
    profile: GoogleProfile,
    dto: GoogleConfirmDto,
    context: RequestContext,
  ): Promise<string> {
    const [firstToken, ...restTokens] = profile.name.split(/\s+/).filter(Boolean);
    const firstName = (profile.givenName ?? firstToken ?? profile.email.split('@')[0]).slice(0, 75);
    const lastName = (profile.familyName ?? (restTokens.join(' ') || null))?.slice(0, 75) ?? null;
    const fullName = profile.name.slice(0, 150);
    const phone = dto.mobile ? `${INDIA_COUNTRY_CODE}${dto.mobile}` : null;
    // An address someone has proved as their secondary email is taken.
    if (await emailProvedAsSecondary(this.prisma, profile.email)) {
      throw new ConflictException(REGISTRATION_MESSAGES.DUPLICATE_EMAIL);
    }

    for (let attempt = 1; ; attempt += 1) {
      try {
        // One transaction: the account never exists without its audit row.
        return await this.prisma.$transaction(
          async (tx) => {
            const username = await generateUsername(firstName, lastName, async (candidate) =>
              Boolean(
                await tx.user.findFirst({ where: { username: candidate }, select: { id: true } }),
              ),
            );
            const user = await tx.user.create({
              data: {
                fullName,
                firstName,
                lastName,
                username,
                email: profile.email,
                authProvider: 'google',
                passwordHash: null,
                oauthSub: profile.sub,
                avatarUrl: profile.picture ?? null,
                accountRole: [],
                accountType: 'individual',
                // Google proved the email, so there is no code to wait for.
                accountState: ACCOUNT_STATES.ACTIVE,
                emailVerified: true,
                phone,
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
                  email: profile.email,
                  provider: 'google',
                  accountState: ACCOUNT_STATES.ACTIVE,
                  termsAccepted: true,
                  termsVersion: TERMS_VERSION,
                },
                ipAddress: context.ipAddress,
                userAgent: context.userAgent,
              },
              tx,
            );
            return user.id;
          },
          // 60s: Google sign-up runs username generation + user + audit in one
          // transaction; a slow database must not make it fail with P2028.
          { timeout: 60_000 },
        );
      } catch (error) {
        if (isUniqueViolation(error, 'phone')) {
          throw new ConflictException(REGISTRATION_MESSAGES.DUPLICATE_MOBILE);
        }
        if (isUniqueViolation(error, 'email')) {
          throw new ConflictException(REGISTRATION_MESSAGES.DUPLICATE_EMAIL);
        }
        if (isUniqueViolation(error, 'oauth_sub')) {
          throw new ConflictException(GOOGLE_MESSAGES.DUPLICATE_GOOGLE);
        }
        // Two sign-ups with the same name can pick the same handle; the loser
        // regenerates against the committed row and tries again.
        if (isUniqueViolation(error, 'username') && attempt < 3) continue;
        throw error;
      }
    }
  }

  /** Records a refused Google sign-in and tells the caller why. */
  async fail(
    reason: GoogleFailureReason,
    context: RequestContext,
    actorId?: string,
  ): Promise<CallbackOutcome> {
    await this.audit.logAction({
      actorId,
      actorType: 'user',
      action: 'login_failed',
      entityType: 'user',
      entityId: actorId,
      result: 'failure',
      newValue: { provider: 'google', reason },
      ipAddress: context.ipAddress,
      userAgent: context.userAgent,
    });
    return { kind: 'failed', reason };
  }

  private async signIn(userId: string, context: RequestContext, rememberMe = false): Promise<CreatedSession> {
    // Google proved the address (email_verified, checked above): on a work
    // domain it earns the verified tick. The hd claim alone is never trusted.
    await this.badges?.evaluate(userId, 'google_sign_in');
    // The device is recorded before the session is created, so the session
    // names the device it belongs to (M2-6-12A). A Google sign-in from a
    // device the person has not used before raises the new-device alert, the
    // same as any other sign-in.
    const device = await this.signInDevice.record(userId, {
      deviceCookie: context.deviceCookie,
      userAgent: context.userAgent,
      ipAddress: context.ipAddress,
    });
    const tokens = await this.sessions.createSession(
      userId,
      device.deviceHash,
      ...(rememberMe ? [{ rememberMe: true }] : []),
    );
    // M2-6-16B: tell the person if this sign-in signed another session out.
    await this.evictions.notify(userId, tokens.evictedSessionIds);
    await this.audit.logAction({
      actorId: userId,
      actorType: 'user',
      action: 'login',
      entityType: 'user',
      entityId: userId,
      sessionId: tokens.sessionId,
      newValue: { provider: 'google' },
      ipAddress: context.ipAddress,
      userAgent: context.userAgent,
    });
    return { ...tokens, deviceCookie: device.cookie };
  }
}
