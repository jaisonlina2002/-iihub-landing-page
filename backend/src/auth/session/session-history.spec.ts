import { describe, expect, it, jest, beforeEach } from '@jest/globals';

import { SessionService } from './session.service';

describe('SessionService history (M2-6-16C)', () => {
  const userId = '11111111-1111-4111-8111-111111111111';
  const sessionId = '22222222-2222-4222-8222-222222222222';

  const make = () => {
    const redis = {
      hget: jest.fn(async () => null),
      hdel: jest.fn(async () => 1),
      hgetall: jest.fn(async () => ({})),
      del: jest.fn(async () => 1),
      publish: jest.fn(async () => 1),
      eval: jest.fn(async () => 1),
    } as any;
    const jwt = {
      verifyAsync: jest.fn(async () => ({ sub: userId, sid: sessionId })),
      signAsync: jest.fn(async () => 'token'),
      decode: jest.fn(() => ({ sub: userId, sid: sessionId })),
    } as any;
    const prisma = {
      userSession: {
        create: jest.fn(async (args: any) => args),
      },
    } as any;
    const service = new SessionService(redis, jwt, prisma);
    return { service, redis, jwt, prisma };
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('records revoked session history when a session is revoked', async () => {
    const { service, redis, prisma } = make();
    const now = Date.now();
    redis.hget.mockResolvedValueOnce(
      JSON.stringify({ refreshHash: 'h', createdAt: now - 1000, lastSeenAt: now - 500, lastActiveAt: now - 500, expiresAt: now + 60_000, deviceHash: 'dev' }),
    );

    await service.revoke(userId, sessionId, 'signed_out');

    expect(prisma.userSession.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          userId,
          sessionId,
          deviceHash: 'dev',
          endReason: 'signed_out',
        }),
      }),
    );
  });

  it('records evicted session history for all revoked sessions', async () => {
    const { service, redis, prisma } = make();
    const a = '33333333-3333-4333-8333-333333333333';
    const b = '44444444-4444-4444-8444-444444444444';
    const now = Date.now();
    redis.hgetall.mockResolvedValueOnce({
      [a]: JSON.stringify({ refreshHash: 'h', createdAt: now - 2000, lastSeenAt: now - 1000, lastActiveAt: now - 1000, expiresAt: now + 60_000 }),
      [b]: JSON.stringify({ refreshHash: 'h', createdAt: now - 3000, lastSeenAt: now - 1500, lastActiveAt: now - 1500, expiresAt: now + 60_000, deviceHash: 'x' }),
    });

    await service.revokeAll(userId, 'revoked');

    expect(prisma.userSession.create).toHaveBeenCalledTimes(2);
    expect(prisma.userSession.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ sessionId: a, endReason: 'revoked' }) }),
    );
    expect(prisma.userSession.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ sessionId: b, endReason: 'revoked', deviceHash: 'x' }) }),
    );
  });

  it('records idle timeout history when a session script reports idle timeout', async () => {
    const { service, redis, prisma } = make();
    const now = Date.now();
    redis.hget.mockResolvedValueOnce(
      JSON.stringify({ refreshHash: 'h', createdAt: now - 10_000, lastSeenAt: now - 5_000, lastActiveAt: now - 5_000, expiresAt: now + 60_000 }),
    );
    redis.eval.mockResolvedValueOnce(2); // idle_timeout

    await expect(service.recordActivity(userId, sessionId)).resolves.toBe(false);

    expect(prisma.userSession.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ userId, sessionId, endReason: 'idle_timeout' }) }),
    );
  });

  it('records absolute expiry history when a session script reports expiry', async () => {
    const { service, redis, prisma } = make();
    const now = Date.now();
    redis.hget.mockResolvedValueOnce(
      JSON.stringify({ refreshHash: 'h', createdAt: now - 10_000, lastSeenAt: now - 5_000, lastActiveAt: now - 5_000, expiresAt: now - 1 }),
    );
    redis.eval.mockResolvedValueOnce(3); // expired

    await expect(service.recordActivity(userId, sessionId)).resolves.toBe(false);

    expect(prisma.userSession.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ userId, sessionId, endReason: 'expired' }) }),
    );
  });
});
