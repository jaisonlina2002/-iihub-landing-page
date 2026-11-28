/// <reference types="jest" />

import 'dotenv/config';

import { randomUUID } from 'node:crypto';

import { ConfigModule } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import type Redis from 'ioredis';

import { PrismaModule } from '../../../libs/database/postgres/prisma.module';
import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import { RateLimitService } from '../../../libs/rate-limit/rate-limit.service';
import type { NotificationsGateway } from '../../notification-service/notifications/notifications.gateway';
import type { RelationshipsService } from '../../relationship-service/relationships/relationships.service';
import { MessagingContextService } from './messaging-context.service';
import { MessagingWorkerService } from './messaging-worker.service';
import { MessagingService } from './messaging.service';

const databaseUrl = process.env.DATABASE_URL;
const isCi = process.env.CI === 'true' || process.env.GITHUB_ACTIONS === 'true';
if (!databaseUrl && isCi) throw new Error('messaging tests require DATABASE_URL.');
const describeDb = databaseUrl ? describe : describe.skip;

/** Just enough Redis for counters, presence and rate limits, in memory. */
function fakeRedis(): Redis {
  const store = new Map<string, string>();
  const sets = new Map<string, Set<string>>();
  const api = {
    get: async (k: string) => store.get(k) ?? null,
    set: async (k: string, v: string) => {
      store.set(k, v);
      return 'OK';
    },
    del: async (k: string) => (store.delete(k) ? 1 : 0),
    exists: async (k: string) => (store.has(k) || sets.has(k) ? 1 : 0),
    incr: async (k: string) => api.incrby(k, 1),
    incrby: async (k: string, n: number) => {
      const next = Number(store.get(k) ?? 0) + n;
      store.set(k, String(next));
      return next;
    },
    expire: async () => 1,
    ttl: async () => 60,
    sadd: async (k: string, v: string) => {
      const s = sets.get(k) ?? new Set<string>();
      s.add(v);
      sets.set(k, s);
      return 1;
    },
    scard: async (k: string) => sets.get(k)?.size ?? 0,
  };
  return api as unknown as Redis;
}

describeDb('Messaging (real database)', () => {
  let module: TestingModule;
  let prisma: PrismaService;
  let messaging: MessagingService;
  let worker: MessagingWorkerService;
  const events: Array<{ userId: string; event: string; payload: unknown }> = [];

  const adultDob = new Date('1998-01-01');
  const person = async (over: { dateOfBirth?: Date | null; policy?: 'connections' | 'verified' } = {}) => {
    const tag = randomUUID().slice(0, 8);
    const user = await prisma.user.create({
      data: {
        fullName: `Chat ${tag}`,
        firstName: 'Chat',
        lastName: tag,
        username: `chat${tag}`,
        email: `chat-${tag}@iihub.test`,
        consentAt: new Date(),
        accountState: 'active',
        emailVerified: true,
        dateOfBirth: over.dateOfBirth === undefined ? adultDob : over.dateOfBirth,
      },
      select: { id: true },
    });
    if (over.policy) await prisma.messagingSettings.create({ data: { userId: user.id, dmPolicy: over.policy } });
    return user.id;
  };
  const connect = (a: string, b: string) =>
    prisma.userConnection.create({ data: { requesterId: a, addresseeId: b, status: 'accepted' } });
  const say = (me: string, other: string, body: string, extra: Record<string, unknown> = {}) =>
    messaging.start(me, { userId: other, clientMsgId: randomUUID(), body, ...extra });

  beforeAll(async () => {
    const redis = fakeRedis();
    const gateway = { emitEvent: (userId: string, event: string, payload: unknown) => events.push({ userId, event, payload }) };
    module = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ isGlobal: true }), PrismaModule],
      providers: [MessagingContextService],
    }).compile();
    prisma = module.get(PrismaService);
    const relationships = {
      block: async (me: string, other: string) => {
        await prisma.userConnection.deleteMany({
          where: { OR: [{ requesterId: me, addresseeId: other }, { requesterId: other, addresseeId: me }] },
        });
        await prisma.userConnection.create({ data: { requesterId: me, addresseeId: other, status: 'blocked' } });
      },
    } as unknown as RelationshipsService;
    messaging = new MessagingService(
      prisma,
      {} as never, // ObjectStorage: attachment routes are covered separately.
      redis,
      new RateLimitService(redis),
      module.get(MessagingContextService),
      undefined,
      gateway as unknown as NotificationsGateway,
      undefined,
      relationships,
    );
    worker = new MessagingWorkerService(prisma, messaging, redis, { get: () => undefined } as never);
  });

  afterAll(async () => {
    await module?.close();
  });

  it('keeps one thread per pair, whoever writes first, and a resend is not a duplicate', async () => {
    const a = await person();
    const b = await person();
    await connect(a, b);

    const clientMsgId = randomUUID();
    const first = await messaging.start(a, { userId: b, clientMsgId, body: 'Hi Riya' });
    const replay = await messaging.start(a, { userId: b, clientMsgId, body: 'Hi Riya' });
    expect(first.state).toBe('open');
    expect(replay.message.id).toBe(first.message.id);
    expect(await prisma.message.count({ where: { conversationId: first.conversationId } })).toBe(1);

    const back = await say(b, a, 'Hello!');
    expect(back.conversationId).toBe(first.conversationId);
    expect(await prisma.conversation.count({ where: { OR: [{ userLowId: a, userHighId: b }, { userLowId: b, userHighId: a }] } })).toBe(1);
  });

  it('two people starting at the same moment still get one thread', async () => {
    const a = await person();
    const b = await person();
    await connect(a, b);
    const [x, y] = await Promise.all([say(a, b, 'hey'), say(b, a, 'hey')]);
    expect(x.conversationId).toBe(y.conversationId);
  });

  it('defaults to connections only: a stranger is refused with the same answer as a block', async () => {
    const a = await person();
    const b = await person();
    await expect(say(a, b, 'hello')).rejects.toThrow('You can’t message this person.');
    expect((await messaging.canMessage(a, b)).mode).toBe('refuse');
  });

  it('a stranger who allows requests gets a structured request: accept opens it, with a notice', async () => {
    const a = await person();
    const b = await person({ policy: 'verified' });
    expect((await messaging.canMessage(a, b)).mode).toBe('request');
    await expect(say(a, b, 'hello')).rejects.toThrow('Choose what your message is about.');

    const req = await say(a, b, 'Could you review my robotics capstone?', { purpose: 'project_review' });
    expect(req.state).toBe('request');
    // The sender waits: no second message until answered.
    await expect(messaging.send(a, req.conversationId, { clientMsgId: randomUUID(), body: 'ping?' })).rejects.toThrow();

    const inbox = await messaging.inbox(b);
    expect(inbox.items.find((i) => i.id === req.conversationId)?.requestToMe).toBe(true);

    await messaging.accept(b, req.conversationId);
    const thread = await messaging.thread(a, req.conversationId);
    expect(thread.conversation.state).toBe('open');
    expect(thread.messages.at(-1)).toMatchObject({ kind: 'notice' });
    await expect(messaging.send(a, req.conversationId, { clientMsgId: randomUUID(), body: 'Thank you!' })).resolves.toMatchObject({ mine: true });
  });

  it('a decline always answers the sender politely, and an unanswered request expires after 14 days', async () => {
    const a = await person();
    const b = await person({ policy: 'verified' });
    const req = await say(a, b, 'Internship question', { purpose: 'internship_enquiry' });
    await messaging.decline(b, req.conversationId, 'not_now');
    const seen = await messaging.thread(a, req.conversationId);
    expect(seen.conversation.state).toBe('declined');
    expect(seen.messages.at(-1)?.body).toMatch(/can’t take this on right now/);

    const c = await person();
    const d = await person({ policy: 'verified' });
    const old = await say(c, d, 'Collaboration?', { purpose: 'collaboration' });
    await prisma.conversation.update({ where: { id: old.conversationId }, data: { createdAt: new Date(Date.now() - 15 * 86_400_000) } });
    expect(await worker.expireRequests()).toBeGreaterThanOrEqual(1);
    const expired = await messaging.thread(c, old.conversationId);
    expect(expired.conversation.state).toBe('expired');
    expect(expired.messages.at(-1)?.body).toMatch(/No reply this time/);
  });

  it('under-18 and unknown-age people: connections only, and contact details to them are held', async () => {
    const adultId = await person();
    const minorId = await person({ dateOfBirth: new Date('2012-03-01'), policy: 'verified' });
    const unknownId = await person({ dateOfBirth: null, policy: 'verified' });
    await expect(say(adultId, minorId, 'hi', { purpose: 'collaboration' })).rejects.toThrow('You can’t message this person.');
    await expect(say(adultId, unknownId, 'hi', { purpose: 'collaboration' })).rejects.toThrow('You can’t message this person.');

    await connect(adultId, minorId);
    const sent = await say(adultId, minorId, 'call me on 98765 43210');
    expect(sent.message.held).toBe(true);
    const minorView = await messaging.thread(minorId, sent.conversationId);
    expect(minorView.messages).toHaveLength(0);
    const unread = await messaging.unreadTotal(minorId);
    expect(unread).toBe(0);
  });

  it('counts unread for the recipient and zeroes it on read; a non-participant gets 404', async () => {
    const a = await person();
    const b = await person();
    const outsider = await person();
    await connect(a, b);
    const sent = await say(a, b, 'Are you free Friday?');
    expect(await messaging.unreadTotal(b)).toBe(1);
    await messaging.markRead(b, sent.conversationId, sent.message.id);
    expect(await messaging.unreadTotal(b)).toBe(0);
    expect(events.some((e) => e.userId === a && e.event === 'chat:read')).toBe(true);
    await expect(messaging.thread(outsider, sent.conversationId)).rejects.toThrow('Conversation not found.');
  });

  it('a block is silent: the blocked person is told nothing, and their next send is refused', async () => {
    const a = await person();
    const b = await person();
    await connect(a, b);
    const chat = await say(a, b, 'hello');
    events.length = 0;
    await messaging.block(b, chat.conversationId);
    expect(events.filter((e) => e.event === 'chat:revoked').map((e) => e.userId)).toEqual([b]);
    await expect(messaging.send(a, chat.conversationId, { clientMsgId: randomUUID(), body: 'still there?' })).rejects.toThrow(
      'You can’t message this person.',
    );
  });

  it('clear chat hides history for me only', async () => {
    const a = await person();
    const b = await person();
    await connect(a, b);
    const chat = await say(a, b, 'first');
    await messaging.clear(a, chat.conversationId);
    expect((await messaging.thread(a, chat.conversationId)).messages).toHaveLength(0);
    expect((await messaging.thread(b, chat.conversationId)).messages).toHaveLength(1);
  });
});
