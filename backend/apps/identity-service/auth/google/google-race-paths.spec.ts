import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { ConflictException, UnauthorizedException } from '@nestjs/common';

import { Prisma } from '../../../../libs/database/generated/prisma/client';
import { REGISTRATION_MESSAGES } from '../registration/registration.constants';
import type { GoogleConfirmDto } from './dto/google-confirm.dto';
import type { GoogleProfile } from './google-oauth.client';
import { GoogleAuthService } from './google-auth.service';
import { GOOGLE_MESSAGES } from './google.constants';

/**
 * The paths of Google sign-in that a real database can only reach by luck:
 * two requests colliding on the same Google account, mobile or username, and
 * the defensive refusals. Prisma, Redis and Google are mocks; the HTTP spec
 * (tc-auth-007) proves the normal paths against Postgres.
 */

type Fn = (...args: unknown[]) => Promise<unknown>;

const uniqueViolation = (field: string) =>
  new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
    code: 'P2002',
    clientVersion: 'test',
    meta: { target: [field] },
  });

const profile = (overrides: Partial<GoogleProfile> = {}): GoogleProfile => ({
  sub: 'sub-1',
  email: 'asha@example.test',
  emailVerified: true,
  name: 'Asha Rao',
  givenName: 'Asha',
  familyName: 'Rao',
  picture: 'https://lh3.example.test/a.jpg',
  ...overrides,
});

describe('GoogleAuthService race and defensive paths (M2-4-07)', () => {
  const savedEnv = { ...process.env };
  let prisma: {
    user: { findUnique: jest.Mock<Fn>; update: jest.Mock<Fn> };
    userEmail: { findFirst: jest.Mock<Fn> };
    $transaction: jest.Mock<Fn>;
  };
  let audit: { logAction: jest.Mock<Fn> };
  let sessions: { createSession: jest.Mock<Fn> };
  let signInDevice: { record: jest.Mock<Fn> };
  let store: Record<'saveState' | 'consumeState' | 'savePending' | 'getPending' | 'deletePending', jest.Mock<Fn>>;
  let client: Record<'authorizationUrl' | 'exchangeCode' | 'fetchProfile', jest.Mock<Fn>>;
  let service: GoogleAuthService;

  const callback = () =>
    service.handleCallback({ code: 'c', state: 's' }, 's'); // no request context: uses the default

  beforeEach(() => {
    process.env = { ...savedEnv };
    process.env.GOOGLE_CLIENT_ID = 'id';
    process.env.GOOGLE_CLIENT_SECRET = 'secret';
    process.env.GOOGLE_REDIRECT_URI = 'https://api.example.test/api/auth/callback';
    prisma = {
      user: { findUnique: jest.fn<Fn>(), update: jest.fn<Fn>() },
      // Settings -> Emails rows: nobody has proved the address as a secondary email.
      userEmail: { findFirst: jest.fn<Fn>().mockResolvedValue(null) },
      $transaction: jest.fn<Fn>((fn: any) => fn(prisma)),
    };
    audit = { logAction: jest.fn<Fn>().mockResolvedValue(undefined) };
    signInDevice = {
      record: jest.fn<Fn>().mockResolvedValue({
        device: { id: 'd-1', label: 'Chrome on Windows', maskedIp: '203.0.113.x', lastSeenAt: new Date() },
        isNew: false,
        cookieValue: 'u-1.secret',
        deviceHash: 'hash-1',
        cookie: 'i2hub_did=u-1.secret',
      }),
    };
    sessions = {
      createSession: jest.fn<Fn>().mockResolvedValue({
        sessionId: 's-1',
        accessToken: 'a',
        refreshToken: 'r',
        expiresIn: 1800,
      }),
    };
    store = {
      saveState: jest.fn<Fn>().mockResolvedValue(undefined),
      consumeState: jest.fn<Fn>().mockResolvedValue('verifier'),
      savePending: jest.fn<Fn>().mockResolvedValue('ticket-1'),
      getPending: jest.fn<Fn>(),
      deletePending: jest.fn<Fn>().mockResolvedValue(undefined),
    };
    client = {
      authorizationUrl: jest.fn<Fn>().mockReturnValue('https://accounts.google.test/auth' as never),
      exchangeCode: jest.fn<Fn>().mockResolvedValue({ accessToken: 'at' }),
      fetchProfile: jest.fn<Fn>().mockResolvedValue(profile()),
    };
    service = new GoogleAuthService(
      prisma as never,
      audit as never,
      sessions as never,
      signInDevice as never,
      // M2-6-16B: the eviction notifier.
      { notify: jest.fn<Fn>().mockResolvedValue(undefined) } as never,
      store as never,
      client as never,
    );
  });

  describe('start', () => {
    it('says nothing is possible when the OAuth client is not set up', async () => {
      process.env.GOOGLE_CLIENT_SECRET = '';
      await expect(service.start()).resolves.toBeNull();
      expect(store.saveState).not.toHaveBeenCalled();
    });

    it('stores the verifier server-side and sends only its S256 challenge', async () => {
      const started = await service.start();
      expect(started?.url).toBe('https://accounts.google.test/auth');
      const [state, verifier] = store.saveState.mock.calls[0] as [string, string];
      expect(started?.state).toBe(state);
      const sent = client.authorizationUrl.mock.calls[0][0] as { state: string; codeChallenge: string };
      expect(sent.state).toBe(state);
      expect(sent.codeChallenge).not.toBe(verifier);
    });
  });

  describe('a Google account that is already linked', () => {
    it('is refused if it somehow belongs to a non-individual account', async () => {
      prisma.user.findUnique.mockResolvedValueOnce({
        id: 'u-1',
        accountType: 'organization',
        accountState: 'active',
        deletedAt: null,
      });
      await expect(callback()).resolves.toEqual({ kind: 'failed', reason: 'individuals_only' });
      expect(sessions.createSession).not.toHaveBeenCalled();
    });

    it('is refused if the account was deleted', async () => {
      prisma.user.findUnique.mockResolvedValueOnce({
        id: 'u-1',
        accountType: 'individual',
        accountState: 'active',
        deletedAt: new Date(),
      });
      await expect(callback()).resolves.toEqual({ kind: 'failed', reason: 'account_inactive' });
    });
  });

  describe('linking to an existing account', () => {
    const existing = {
      id: 'u-2',
      accountType: 'individual',
      accountState: 'active',
      deletedAt: null,
      oauthSub: null,
      avatarUrl: null,
    };

    beforeEach(() => {
      prisma.user.findUnique.mockResolvedValueOnce(null).mockResolvedValueOnce(existing);
    });

    it('treats losing a race for the same Google account as a conflict, not an error', async () => {
      prisma.user.update.mockRejectedValueOnce(uniqueViolation('oauth_sub'));
      await expect(callback()).resolves.toEqual({ kind: 'failed', reason: 'account_conflict' });
      expect(sessions.createSession).not.toHaveBeenCalled();
    });

    it('does not hide an unexpected database error', async () => {
      const boom = new Error('connection lost');
      prisma.user.update.mockRejectedValueOnce(boom);
      await expect(callback()).rejects.toBe(boom);
    });

    it('does not set a photo when Google sent none and the account has none', async () => {
      client.fetchProfile.mockResolvedValueOnce(profile({ picture: undefined }));
      prisma.user.update.mockResolvedValueOnce({});
      await callback();
      const data = (prisma.user.update.mock.calls[0][0] as { data: { avatarUrl: unknown } }).data;
      expect(data.avatarUrl).toBeNull();
    });
  });

  describe('confirm (creating the account)', () => {
    const dto = { acceptTerms: true } as GoogleConfirmDto;

    beforeEach(() => {
      store.getPending.mockResolvedValue(profile());
      prisma.$transaction.mockResolvedValue('u-9');
    });

    it('needs a ticket that still exists', async () => {
      await expect(service.confirm(undefined, dto)).rejects.toThrow(UnauthorizedException);
      store.getPending.mockResolvedValueOnce(null);
      await expect(service.confirm('expired', dto)).rejects.toThrow(GOOGLE_MESSAGES.PENDING_MISSING);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('creates the account, spends the ticket and signs the person in (no request context)', async () => {
      const tokens = await service.confirm('ticket-1', dto);
      expect(tokens.accessToken).toBe('a');
      expect(store.deletePending).toHaveBeenCalledWith('ticket-1');
      expect(audit.logAction).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'login', actorId: 'u-9' }),
      );
    });

    it.each([
      ['phone', REGISTRATION_MESSAGES.DUPLICATE_MOBILE],
      ['email', REGISTRATION_MESSAGES.DUPLICATE_EMAIL],
      ['oauth_sub', GOOGLE_MESSAGES.DUPLICATE_GOOGLE],
    ])('a collision on %s is a 409 with the right message, and the ticket is kept', async (field, message) => {
      prisma.$transaction.mockRejectedValueOnce(uniqueViolation(field));
      const error = await service.confirm('ticket-1', dto).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(ConflictException);
      expect((error as Error).message).toBe(message);
      expect(store.deletePending).not.toHaveBeenCalled();
      expect(sessions.createSession).not.toHaveBeenCalled();
    });

    it('retries the generated username when two people pick the same one', async () => {
      prisma.$transaction
        .mockRejectedValueOnce(uniqueViolation('username'))
        .mockRejectedValueOnce(uniqueViolation('username'))
        .mockResolvedValueOnce('u-9');
      await expect(service.confirm('ticket-1', dto)).resolves.toMatchObject({ accessToken: 'a' });
      expect(prisma.$transaction).toHaveBeenCalledTimes(3);
    });

    it('gives up after three username collisions, and rethrows anything unexpected', async () => {
      const taken = uniqueViolation('username');
      prisma.$transaction.mockRejectedValue(taken);
      await expect(service.confirm('ticket-1', dto)).rejects.toBe(taken);
      expect(prisma.$transaction).toHaveBeenCalledTimes(3);

      prisma.$transaction.mockReset();
      const boom = new Error('connection lost');
      prisma.$transaction.mockRejectedValueOnce(boom);
      await expect(service.confirm('ticket-1', dto)).rejects.toBe(boom);
    });

    it('builds a sensible name when Google gives no separate given and family names', async () => {
      store.getPending.mockResolvedValue(
        profile({ name: 'Asha Rao Kumar', givenName: undefined, familyName: undefined }),
      );
      prisma.$transaction.mockImplementationOnce(async (run) => {
        const created: Record<string, unknown> = {};
        const tx = {
          user: {
            findFirst: jest.fn<Fn>().mockResolvedValue(null),
            create: jest.fn<Fn>().mockImplementation(async (args) => {
              Object.assign(created, (args as { data: object }).data);
              return { id: 'u-9' };
            }),
          },
        };
        await (run as (t: unknown) => Promise<unknown>)(tx);
        expect(created).toMatchObject({ firstName: 'Asha', lastName: 'Rao Kumar', phone: null });
        return 'u-9';
      });
      await service.confirm('ticket-1', dto);
    });

    it('falls back to the email name when the Google name is blank', async () => {
      store.getPending.mockResolvedValue(
        profile({ name: '   ', givenName: undefined, familyName: undefined, email: 'solo@example.test' }),
      );
      prisma.$transaction.mockImplementationOnce(async (run) => {
        const created: Record<string, unknown> = {};
        const tx = {
          user: {
            findFirst: jest.fn<Fn>().mockResolvedValue(null),
            create: jest.fn<Fn>().mockImplementation(async (args) => {
              Object.assign(created, (args as { data: object }).data);
              return { id: 'u-9' };
            }),
          },
        };
        await (run as (t: unknown) => Promise<unknown>)(tx);
        expect(created).toMatchObject({ firstName: 'solo', lastName: null });
        return 'u-9';
      });
      await service.confirm('ticket-1', dto);
    });
  });
});
