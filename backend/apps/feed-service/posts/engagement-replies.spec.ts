import { describe, expect, it, jest } from '@jest/globals';

import { NotificationType } from '../../notification-service/notifications/notification-types';
import type { NotificationsService } from '../../notification-service/notifications/notifications.service';
import type { PrismaService } from '../../../libs/database/postgres/prisma.service';
import { EngagementService, THREAD_NOTIFY_MAX } from './engagement.service';

const POST_AUTHOR = '00000000-0000-4000-8000-0000000000a1';
const ROOT_AUTHOR = '00000000-0000-4000-8000-0000000000a2';
const REPLY_AUTHOR = '00000000-0000-4000-8000-0000000000a3';
const WRITER = '00000000-0000-4000-8000-0000000000a4';
const BLOCKED = '00000000-0000-4000-8000-0000000000a5';
const POST = '00000000-0000-4000-8000-0000000000c3';
const ROOT = '00000000-0000-4000-8000-0000000000d1';
const CHILD = '00000000-0000-4000-8000-0000000000d2';

type Row = { id: string; authorId: string; parentId: string | null; deletedAt: Date | null };

/**
 * Prisma, just deep enough for replies: a comment table in memory, users who
 * are all active except those in `blocked` (a block with the writer).
 */
function setup(opts: { participants?: string[]; blocked?: string[] } = {}) {
  const rows: Row[] = [
    { id: ROOT, authorId: ROOT_AUTHOR, parentId: null, deletedAt: null },
    { id: CHILD, authorId: REPLY_AUTHOR, parentId: ROOT, deletedAt: null },
    ...(opts.participants ?? []).map((authorId, i) => ({
      id: `00000000-0000-4000-8000-00000000e${String(i).padStart(3, '0')}`,
      authorId,
      parentId: ROOT,
      deletedAt: null,
    })),
  ];
  let seq = 0;
  const blocked = new Set(opts.blocked ?? []);
  const prisma = {
    // The viewer's institution scope (post-visibility): none, so every post read here is public.
    institutionAssociation: { findMany: async () => [] }, institutionMember: { findMany: async () => [] },
    post: { findFirst: jest.fn(async () => ({ id: POST, authorId: POST_AUTHOR, title: 'Campus hackathon' })) },
    userConnection: { findFirst: jest.fn(async () => null) },
    postComment: {
      findFirst: jest.fn(async ({ where }: { where: { id: string; parentId?: null } }) => {
        const r = rows.find((x) => x.id === where.id && x.deletedAt === null);
        if (!r || (where.parentId === null && r.parentId !== null)) return null;
        const parent = r.parentId ? rows.find((x) => x.id === r.parentId)! : null;
        return { ...r, parent: parent ? { authorId: parent.authorId, deletedAt: parent.deletedAt } : null };
      }),
      findMany: jest.fn(async ({ where, take }: { where: { parentId: string; id?: { not: string } }; take: number }) =>
        rows
          .filter((r) => r.parentId === where.parentId && r.deletedAt === null && r.id !== where.id?.not)
          .reverse()
          .slice(0, take)
          .map((r) => ({ authorId: r.authorId })),
      ),
      create: jest.fn(async ({ data }: { data: { authorId: string; parentId: string | null; body: string } }) => {
        seq += 1;
        const row = { id: `00000000-0000-4000-8000-0000000f${String(seq).padStart(4, '0')}`, authorId: data.authorId, parentId: data.parentId, deletedAt: null };
        rows.push(row);
        return { ...row, body: data.body, createdAt: new Date(), author: { fullName: 'Writer', avatarUrl: null } };
      }),
    },
    user: {
      findMany: jest.fn(async ({ where }: { where: { id?: { in: string[] }; username?: unknown } }) =>
        where.id && 'in' in where.id ? where.id.in.filter((id) => !blocked.has(id)).map((id) => ({ id })) : [],
      ),
    },
  };
  const writeMany = jest.fn(async (inputs: Array<Record<string, unknown>>) => inputs.length);
  const notifications = {
    write: jest.fn(async () => ({})),
    writeMany,
    eventIdFor: (...parts: string[]) => parts.join('|'),
  };
  const service = new EngagementService(prisma as unknown as PrismaService, notifications as unknown as NotificationsService);
  return { service, prisma, writeMany, rows };
}

const recipients = (writeMany: jest.Mock<(inputs: Array<Record<string, unknown>>) => Promise<number>>) =>
  writeMany.mock.calls.flatMap(([inputs]) => inputs.map((i) => i.userId as string));

describe('comment replies', () => {
  it('stores a reply to a reply under the same top-level comment (one level deep)', async () => {
    const { service, prisma } = setup();
    const { comment } = await service.addReply(WRITER, POST, CHILD, 'Agreed');

    expect(prisma.postComment.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ parentId: ROOT, authorId: WRITER }) }),
    );
    expect(comment).toMatchObject({ parentId: ROOT, mine: true, replyCount: 0 });
  });

  it('tells the person replied to, the thread starter and the post author - once each', async () => {
    const { service, writeMany } = setup();
    await service.addReply(WRITER, POST, CHILD, 'Agreed');

    const to = recipients(writeMany);
    expect(to.sort()).toEqual([POST_AUTHOR, ROOT_AUTHOR, REPLY_AUTHOR].sort());
    const byUser = new Map(writeMany.mock.calls[0]![0].map((i) => [i.userId, i]));
    expect(byUser.get(REPLY_AUTHOR)).toMatchObject({ title: 'Someone replied to your review', type: NotificationType.COMMENT_REPLY });
    expect(byUser.get(ROOT_AUTHOR)).toMatchObject({ title: 'New reply in a thread you started' });
    expect(byUser.get(POST_AUTHOR)).toMatchObject({ title: 'New reply on your post' });
  });

  it('deduplicates: one person in several roles hears once, with the first reason', async () => {
    // ROOT_AUTHOR is "replied to", "thread starter" AND wrote two later replies.
    const { service, writeMany } = setup({ participants: [ROOT_AUTHOR, ROOT_AUTHOR] });
    await service.addReply(WRITER, POST, ROOT, 'Hi');

    const to = recipients(writeMany);
    expect(to.filter((id) => id === ROOT_AUTHOR)).toHaveLength(1);
    expect(writeMany.mock.calls[0]![0].find((i) => i.userId === ROOT_AUTHOR)).toMatchObject({
      title: 'Someone replied to your review',
    });
    expect(new Set(to).size).toBe(to.length);
  });

  it('never tells the writer, even when they own the post or the thread', async () => {
    const { service, writeMany } = setup();
    await service.addReply(ROOT_AUTHOR, POST, ROOT, 'Replying to myself');
    expect(recipients(writeMany)).not.toContain(ROOT_AUTHOR);
  });

  it('skips people in a block with the writer', async () => {
    const { service, writeMany } = setup({ participants: [BLOCKED], blocked: [BLOCKED] });
    await service.addReply(WRITER, POST, ROOT, 'Hello thread');
    expect(recipients(writeMany)).not.toContain(BLOCKED);
  });

  it('caps thread participants, whatever the thread size', async () => {
    const crowd = Array.from({ length: THREAD_NOTIFY_MAX + 15 }, (_, i) => `00000000-0000-4000-8000-0000000b${String(i).padStart(4, '0')}`);
    const { service, writeMany } = setup({ participants: crowd });
    await service.addReply(WRITER, POST, ROOT, 'Busy thread');

    const to = recipients(writeMany);
    // replied-to + post author + capped participants (REPLY_AUTHOR is a participant too)
    expect(to.length).toBeLessThanOrEqual(2 + THREAD_NOTIFY_MAX);
    expect(new Set(to).size).toBe(to.length);
  });

  it('uses one event id per (reply, recipient), so a retry cannot notify twice', async () => {
    const { service, writeMany } = setup();
    await service.addReply(WRITER, POST, CHILD, 'Agreed');
    const ids = writeMany.mock.calls[0]![0].map((i) => i.eventId as string);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id.startsWith(`${NotificationType.COMMENT_REPLY}|`)).toBe(true);
  });

  it('refuses a reply to a missing or deleted comment', async () => {
    const { service, rows } = setup();
    rows.find((r) => r.id === ROOT)!.deletedAt = new Date();
    await expect(service.addReply(WRITER, POST, ROOT, 'x')).rejects.toThrow('Comment not found.');
    await expect(service.addReply(WRITER, POST, CHILD, 'x')).rejects.toThrow('Comment not found.');
  });

  it('a notification failure never fails the reply', async () => {
    const { service, writeMany } = setup();
    writeMany.mockRejectedValueOnce(new Error('mongo down'));
    await expect(service.addReply(WRITER, POST, CHILD, 'Still saved')).resolves.toHaveProperty('comment');
  });

  it('validates the body like a comment', async () => {
    const { service } = setup();
    await expect(service.addReply(WRITER, POST, ROOT, '   ')).rejects.toThrow('Write something before posting.');
    await expect(service.addReply(WRITER, POST, ROOT, 'x'.repeat(1001))).rejects.toThrow(/at most 1000/);
  });
});
