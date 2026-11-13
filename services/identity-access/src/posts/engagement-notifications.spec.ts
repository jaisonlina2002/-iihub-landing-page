import { describe, expect, it, jest } from '@jest/globals';

import { NotificationType } from '../notifications/notification-types';
import type { NotificationsService } from '../notifications/notifications.service';
import type { PrismaService } from '../prisma/prisma.service';
import { EngagementService } from './engagement.service';

const AUTHOR = '00000000-0000-4000-8000-0000000000a1';
const FAN = '00000000-0000-4000-8000-0000000000b2';
const POST = '00000000-0000-4000-8000-0000000000c3';

/** Just enough of Prisma for like and comment; the notification rules are what is under test. */
function setup(write: jest.Mock<(input: Record<string, unknown>) => Promise<unknown>> = jest.fn(async () => ({}))) {
  let commentSeq = 0;
  const prisma = {
    post: { findFirst: jest.fn(async () => ({ id: POST, authorId: AUTHOR, title: 'Campus hackathon' })) },
    userConnection: { findFirst: jest.fn(async () => null) }, // no block either way
    postLike: { upsert: jest.fn(async () => ({})), deleteMany: jest.fn(async () => ({})) },
    postComment: {
      create: jest.fn(async ({ data }: { data: { body: string; authorId: string } }) => {
        commentSeq += 1;
          // The row a saved review really is: who wrote it, the conversation
          // it belongs to, and whether it has been deleted.
          return {
            id: `comment-${commentSeq}`,
            body: data.body,
            createdAt: new Date(),
            deletedAt: null,
            authorId: data.authorId,
            parentId: null,
            rootId: null,
            replyToUserId: null,
            replyCount: 0,
            author: { fullName: 'Fan', avatarUrl: null, username: 'fan' },
          };
      }),
    },
  };
  const notifications = {
    write,
    // Same shape as the real one: the same parts always give the same id.
    eventIdFor: (...parts: string[]) => parts.join('|'),
  };
  const service = new EngagementService(prisma as unknown as PrismaService, notifications as unknown as NotificationsService);
  jest.spyOn(service, 'statsOne').mockResolvedValue({ likes: 1, comments: 0, reshares: 0, liked: true, reshared: false });
  return { service, write, prisma };
}

describe('engagement notifications', () => {
  it('tells the author when someone else likes their post', async () => {
    const { service, write } = setup();
    await service.setLike(FAN, POST, true);

    expect(write).toHaveBeenCalledTimes(1);
    expect(write).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: AUTHOR,
        actorId: FAN,
        type: NotificationType.POST_LIKED,
        entityType: 'post',
        entityId: POST,
        eventId: `${NotificationType.POST_LIKED}|${POST}|${FAN}`,
      }),
    );
  });

  it('uses the same event id when the same person likes the post again, so it cannot notify twice', async () => {
    const { service, write } = setup();
    await service.setLike(FAN, POST, true);
    await service.setLike(FAN, POST, true);

    const ids = write.mock.calls.map(([input]) => input.eventId);
    expect(ids[0]).toBe(ids[1]);
  });

  it('does not notify for an unlike, or for liking your own post', async () => {
    const { service, write } = setup();
    await service.setLike(FAN, POST, false);
    await service.setLike(AUTHOR, POST, true);
    expect(write).not.toHaveBeenCalled();
  });

  it('tells the author about a comment, and about every later comment by the same person', async () => {
    const { service, write } = setup();
    await service.addComment(FAN, POST, 'Great work');
    await service.addComment(FAN, POST, 'One more thought');

    expect(write).toHaveBeenCalledTimes(2);
    expect(write).toHaveBeenNthCalledWith(1, expect.objectContaining({ userId: AUTHOR, actorId: FAN, type: NotificationType.COMMENT }));
    const [first, second] = write.mock.calls.map(([input]) => input.eventId);
    expect(first).not.toBe(second); // each comment is its own event
  });

  it('does not notify for a comment on your own post', async () => {
    const { service, write } = setup();
    await service.addComment(AUTHOR, POST, 'Thanks everyone');
    expect(write).not.toHaveBeenCalled();
  });

  it('looks the post up once for a comment', async () => {
    const { service, prisma } = setup();
    await service.addComment(FAN, POST, 'Great work');
    expect(prisma.post.findFirst).toHaveBeenCalledTimes(1);
  });

  it('keeps the like when the notification cannot be written', async () => {
    const { service, prisma } = setup(jest.fn(async () => Promise.reject(new Error('database down'))));
    await expect(service.setLike(FAN, POST, true)).resolves.toMatchObject({ liked: true });
    expect(prisma.postLike.upsert).toHaveBeenCalled();
  });

  it('keeps the comment when the notification cannot be written', async () => {
    const { service } = setup(jest.fn(async () => Promise.reject(new Error('database down'))));
    await expect(service.addComment(FAN, POST, 'Great work')).resolves.toMatchObject({ comment: { body: 'Great work', mine: true } });
  });
});
