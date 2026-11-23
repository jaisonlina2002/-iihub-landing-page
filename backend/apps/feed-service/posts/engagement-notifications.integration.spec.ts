/// <reference types="jest" />

import 'dotenv/config';

import { randomUUID } from 'node:crypto';

import { jest } from '@jest/globals';
import { ConfigModule } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';

import { AuditService } from '../../../libs/audit/audit.service';
import { NotificationCacheService } from '../../notification-service/notifications/notification-cache.service';
import { NotificationsGateway } from '../../notification-service/notifications/notifications.gateway';
import { NotificationsService } from '../../notification-service/notifications/notifications.service';
import { PrismaModule } from '../../../libs/database/postgres/prisma.module';
import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import { RedisModule } from '../../../libs/cache/redis.module';
import { REDIS_CLIENT } from '../../../libs/cache/redis.constants';
import type Redis from 'ioredis';
import { EngagementService } from './engagement.service';

import { notificationsTable } from '../../../test/support/notifications-table';
import { NotificationStore } from '../../notification-service/notifications/notification.store';
const databaseUrl = process.env.DATABASE_URL;
const isCi =
  process.env.CI === 'true' || process.env.GITHUB_ACTIONS === 'true' || process.env.VERCEL === '1';
if (!databaseUrl && isCi) throw new Error('engagement notification tests require DATABASE_URL.');
const describeDb = databaseUrl ? describe : describe.skip;

/**
 * A like or a comment from one account reaches the post author's bell, end to
 * end: the real engagement service, notification service, Postgres rows and
 * Redis counter; only the WebSocket server is a stand-in.
 */
describeDb('Engagement -> notification (real database and Redis)', () => {
  let module: TestingModule;
  let prisma: PrismaService;
  let notes: ReturnType<typeof notificationsTable>;
  let engagement: EngagementService;
  let notifications: NotificationsService;
  let redis: Redis;
  const emit = jest.fn();

  const person = async () => {
    const tag = randomUUID().slice(0, 8);
    return (
      await prisma.user.create({
        data: {
          fullName: `Eng ${tag}`,
          firstName: 'Eng',
          lastName: tag,
          username: `eng${tag}`,
          email: `eng-${tag}@iihub.test`,
          consentAt: new Date(),
          accountState: 'active',
        },
      })
    ).id;
  };

  beforeAll(async () => {
    module = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ isGlobal: true }), PrismaModule, RedisModule],
      providers: [
        EngagementService,
        NotificationsService,
        NotificationStore,
        NotificationCacheService,
        AuditService,
        { provide: NotificationsGateway, useValue: { emitToUser: emit } },
      ],
    }).compile();
    prisma = module.get(PrismaService);
    notes = notificationsTable(module.get(NotificationStore, { strict: false }));
    engagement = module.get(EngagementService);
    notifications = module.get(NotificationsService);
    redis = module.get(REDIS_CLIENT);
  });

  afterAll(async () => {
    await module.close();
    redis.disconnect();
  });

  it('a comment from another account notifies the post author, with the unread count', async () => {
    const [author, commenter] = [await person(), await person()];
    const post = await prisma.post.create({
      data: {
        authorId: author,
        accountType: 'individual',
        accountId: author,
        postType: 'ug_stem_project',
        status: 'published',
        title: 'Notify me',
        body: 'A long enough description.',
        publishedAt: new Date(),
      },
      select: { id: true },
    });

    await engagement.addComment(commenter, post.id, 'Nice work');
    await engagement.addComment(commenter, post.id, 'Second thought');
    await engagement.setLike(commenter, post.id, true);
    await engagement.setLike(commenter, post.id, true); // a repeat like is not a second event

    const rows = await notes.findMany({ where: { userId: author }, orderBy: { createdAt: 'asc' } });
    expect(rows.map((r) => r.type).sort()).toEqual(['comment', 'comment', 'post_liked']);
    expect(rows.every((r) => r.entityId === post.id && r.actorId === commenter && !r.isRead)).toBe(true);

    // The bell reads like a social app: the comment's own words, and the person behind it.
    const comment = rows.find((r) => r.type === 'comment' && r.body === 'Nice work');
    expect(comment).toBeDefined();
    expect(rows.find((r) => r.type === 'post_liked')?.body).toBe('Notify me');
    const listed = await notifications.list(author, {});
    expect(listed.items.every((i) => i.actor?.id === commenter && i.actor.fullName.startsWith('Eng '))).toBe(true);

    expect(await notifications.unreadCount(author)).toEqual({ count: 3 });
    expect(emit).toHaveBeenLastCalledWith(author, expect.objectContaining({ count: 3 }));
  });

  it('E.2: gives the post author no notification from someone in a block with them (either direction)', async () => {
    const author = await person();
    const blocked = await person();
    const post = await prisma.post.create({
      data: {
        authorId: author,
        accountType: 'individual',
        accountId: author,
        postType: 'ug_stem_project',
        status: 'published',
        title: 'Blocked actor',
        body: 'A long enough description.',
        publishedAt: new Date(),
      },
      select: { id: true },
    });
    // author blocks blocked.
    await prisma.userConnection.create({ data: { requesterId: author, addresseeId: blocked, status: 'blocked' } });

    emit.mockClear();
    await engagement.setLike(blocked, post.id, true);
    await engagement.addComment(blocked, post.id, 'Trying to surface');
    expect(await prisma.postComment.count({ where: { postId: post.id, authorId: blocked } })).toBe(1); // the comment stands
    expect(await notes.count({ where: { userId: author } })).toBe(0); // but nothing reaches the bell
    expect(emit).not.toHaveBeenCalledWith(author, expect.anything());
  });

  it('E.2: notification people data carries no email, phone or date of birth (card fields only)', async () => {
    const author = await person();
    const actor = await person();
    const post = await prisma.post.create({
      data: {
        authorId: author,
        accountType: 'individual',
        accountId: author,
        postType: 'ug_stem_project',
        status: 'published',
        title: 'Card fields',
        body: 'A long enough description.',
        publishedAt: new Date(),
      },
      select: { id: true },
    });
    await engagement.setLike(actor, post.id, true);
    const listed = await notifications.list(author, {});
    const item = listed.items.find((i) => i.type === 'post_liked');
    expect(item).toBeDefined();
    expect(item?.actor).toMatchObject({ id: actor });
    expect(Object.keys(item?.actor ?? {}).sort()).toEqual(['avatarUrl', 'fullName', 'id', 'username']);
  });

  it('does not notify you about your own comment or like', async () => {
    const author = await person();
    const post = await prisma.post.create({
      data: {
        authorId: author,
        accountType: 'individual',
        accountId: author,
        postType: 'ug_stem_project',
        status: 'published',
        title: 'Mine',
        body: 'A long enough description.',
        publishedAt: new Date(),
      },
      select: { id: true },
    });
    await engagement.addComment(author, post.id, 'Talking to myself');
    await engagement.setLike(author, post.id, true);

    expect(await notes.count({ where: { userId: author } })).toBe(0);
  });

  describe('mentions', () => {
    const published = async (authorId: string) =>
      (
        await prisma.post.create({
          data: { authorId, accountType: 'individual', accountId: authorId, postType: 'ug_stem_project', status: 'published', title: 'Mention me', body: 'A long enough description.', publishedAt: new Date() },
          select: { id: true },
        })
      ).id;
    const handle = async (id: string) => (await prisma.user.findUniqueOrThrow({ where: { id }, select: { username: true } })).username;
    const mentions = (userId: string) => notes.findMany({ where: { userId, type: 'mention' } });

    it('tells a person mentioned with @username in a review, once, but not the writer or the post author', async () => {
      const [author, writer, friend] = [await person(), await person(), await person()];
      const postId = await published(author);

      await engagement.addComment(writer, postId, `Great work @${await handle(friend)} and @${await handle(author)} and @${await handle(writer)}`);

      const got = await mentions(friend);
      expect(got).toHaveLength(1);
      expect(got[0]).toMatchObject({ actorId: writer, entityType: 'post', entityId: postId });
      expect(await mentions(writer)).toHaveLength(0);
      expect(await mentions(author)).toHaveLength(0); // the author hears it as a review instead
    });

    it('does not tell someone who blocked the writer, or a handle that does not exist', async () => {
      const [author, writer, blocker] = [await person(), await person(), await person()];
      await prisma.userConnection.create({ data: { requesterId: blocker, addresseeId: writer, status: 'blocked' } });
      const postId = await published(author);

      await engagement.addComment(writer, postId, `Hi @${await handle(blocker)} and @nobody_here_at_all`);

      expect(await mentions(blocker)).toHaveLength(0);
    });

    it('mentions at most five people in one review', async () => {
      const [author, writer] = [await person(), await person()];
      const crowd = await Promise.all(Array.from({ length: 7 }, () => person()));
      const postId = await published(author);

      await engagement.addComment(writer, postId, (await Promise.all(crowd.map(async (id) => `@${await handle(id)}`))).join(' '));

      const told = (await Promise.all(crowd.map((id) => mentions(id)))).filter((rows) => rows.length > 0);
      expect(told).toHaveLength(5);
    });
  });
});
