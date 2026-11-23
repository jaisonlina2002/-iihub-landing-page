/// <reference types="jest" />

import 'dotenv/config';

import { randomUUID } from 'node:crypto';

import { ConfigModule } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';

import { PrismaModule } from '../../../libs/database/postgres/prisma.module';
import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import { EngagementService } from './engagement.service';

const databaseUrl = process.env.DATABASE_URL;
const isCi =
  process.env.CI === 'true' || process.env.GITHUB_ACTIONS === 'true' || process.env.VERCEL === '1';
if (!databaseUrl && isCi) throw new Error('comment thread tests require DATABASE_URL.');
const describeDb = databaseUrl ? describe : describe.skip;

/**
 * Threaded replies end to end on a real Postgres: the parent/root links, the
 * same-post foreign keys, the trigger that keeps reply_count, soft and hard
 * deletes, blocks and mentions. Notifications are not wired here (the
 * engagement service takes them as optional); they have their own specs.
 */
describeDb('Comment threads (real database)', () => {
  let module: TestingModule;
  let prisma: PrismaService;
  let engagement: EngagementService;

  const person = async () => {
    const tag = randomUUID().slice(0, 8);
    const user = await prisma.user.create({
      data: {
        fullName: `Thread ${tag}`,
        firstName: 'Thread',
        lastName: tag,
        username: `thr${tag}`,
        email: `thr-${tag}@iihub.test`,
        consentAt: new Date(),
        accountState: 'active',
      },
      select: { id: true, username: true },
    });
    return user;
  };

  const publishedPost = async (authorId: string) =>
    (
      await prisma.post.create({
        data: {
          authorId,
          accountType: 'individual',
          accountId: authorId,
          postType: 'ug_stem_project',
          status: 'published',
          title: 'Thread test',
          body: 'A long enough description.',
          publishedAt: new Date(),
        },
        select: { id: true },
      })
    ).id;

  const replyCount = async (id: string) =>
    (await prisma.postComment.findUniqueOrThrow({ where: { id }, select: { replyCount: true } })).replyCount;

  beforeAll(async () => {
    module = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ isGlobal: true }), PrismaModule],
      providers: [EngagementService],
    }).compile();
    prisma = module.get(PrismaService);
    engagement = module.get(EngagementService);
  });

  afterAll(async () => {
    await module.close();
  });

  it('groups replies (and replies to replies) under their top-level comment', async () => {
    const [author, a, b, c] = [await person(), await person(), await person(), await person()];
    const postId = await publishedPost(author.id);

    const { comment: top } = await engagement.addComment(a.id, postId, 'Main comment');
    const { comment: r1 } = await engagement.addComment(b.id, postId, 'First reply', top.id);
    const { comment: r2 } = await engagement.addComment(c.id, postId, 'Reply to the reply', r1.id);

    expect(top).toMatchObject({ parentId: null, rootId: null, replyTo: null, replyCount: 0 });
    expect(r1).toMatchObject({ parentId: top.id, rootId: top.id, replyTo: { username: a.username } });
    // A reply to a reply joins the same conversation and names whom it answers.
    expect(r2).toMatchObject({ parentId: r1.id, rootId: top.id, replyTo: { username: b.username } });
    expect(await replyCount(top.id)).toBe(2);

    const page = await engagement.comments(a.id, postId);
    expect(page.comments.map((x) => x.id)).toEqual([top.id]);
    expect(page.comments[0]).toMatchObject({ replyCount: 2, author: { username: a.username } });

    const replies = await engagement.replies(a.id, postId, top.id);
    expect(replies.replies.map((x) => x.id)).toEqual([r1.id, r2.id]);
    expect(replies.nextCursor).toBeNull();
  });

  it('keeps existing top-level comments as they were', async () => {
    const author = await person();
    const postId = await publishedPost(author.id);
    // A row written the old way: no thread columns at all.
    const old = await prisma.postComment.create({ data: { postId, authorId: author.id, body: 'Before threads' } });
    const page = await engagement.comments(author.id, postId);
    expect(page.comments).toEqual([
      expect.objectContaining({ id: old.id, body: 'Before threads', parentId: null, rootId: null, replyCount: 0, deleted: false }),
    ]);
  });

  it('refuses a parent from another post, a missing parent and a malformed id', async () => {
    const author = await person();
    const [postA, postB] = [await publishedPost(author.id), await publishedPost(author.id)];
    const { comment: onA } = await engagement.addComment(author.id, postA, 'On post A');

    await expect(engagement.addComment(author.id, postB, 'Wrong post', onA.id)).rejects.toMatchObject({ status: 404 });
    await expect(engagement.addComment(author.id, postA, 'Gone', randomUUID())).rejects.toMatchObject({ status: 404 });
    await expect(engagement.addComment(author.id, postA, 'Bad id', 'not-a-uuid')).rejects.toMatchObject({ status: 400 });

    // The database itself refuses a cross-post reply, whatever the code does.
    await expect(
      prisma.postComment.create({
        data: { postId: postB, authorId: author.id, body: 'Sneaky', parentId: onA.id, rootId: onA.id },
      }),
    ).rejects.toThrow();
  });

  it('keeps a deleted comment as a placeholder while it has replies, and counts only live replies', async () => {
    const [a, b] = [await person(), await person()];
    const postId = await publishedPost(a.id);
    const { comment: top } = await engagement.addComment(a.id, postId, 'Will be deleted');
    const { comment: r1 } = await engagement.addComment(b.id, postId, 'Reply one', top.id);
    await engagement.addComment(b.id, postId, 'Reply two', top.id);

    await engagement.deleteComment(a.id, postId, top.id);
    const page = await engagement.comments(b.id, postId);
    expect(page.comments).toEqual([
      expect.objectContaining({ id: top.id, deleted: true, body: '', mine: false, replyCount: 2, mentions: [] }),
    ]);

    await engagement.deleteComment(b.id, postId, r1.id);
    expect(await replyCount(top.id)).toBe(1);
    expect((await engagement.replies(b.id, postId, top.id)).replies).toHaveLength(1);

    // A reply cannot be added under a deleted comment.
    await expect(engagement.addComment(b.id, postId, 'Too late', top.id)).rejects.toMatchObject({ status: 404 });
  });

  it('keeps other people\'s replies when the first comment\'s account is deleted', async () => {
    const [a, b] = [await person(), await person()];
    const postId = await publishedPost(b.id);
    const { comment: top } = await engagement.addComment(a.id, postId, 'From an account that will go');
    const { comment: reply } = await engagement.addComment(b.id, postId, 'Still here', top.id);

    // What account deletion does to a person's comments.
    await prisma.postComment.deleteMany({ where: { authorId: a.id } });

    const kept = await prisma.postComment.findUniqueOrThrow({ where: { id: reply.id } });
    expect(kept).toMatchObject({ parentId: null, rootId: null, body: 'Still here' });
    const page = await engagement.comments(b.id, postId);
    expect(page.comments.map((x) => x.id)).toEqual([reply.id]);
  });

  it('refuses a reply to someone in a block with you', async () => {
    const [a, b] = [await person(), await person()];
    const postId = await publishedPost(a.id);
    const { comment: top } = await engagement.addComment(a.id, postId, 'Hello');
    await prisma.userConnection.create({ data: { requesterId: a.id, addresseeId: b.id, status: 'blocked' } });
    await expect(engagement.addComment(b.id, postId, 'Let me in', top.id)).rejects.toMatchObject({ status: 403 });
  });

  it('links only mentions of real accounts the reader may reach', async () => {
    const [writer, friend, blocker] = [await person(), await person(), await person()];
    const postId = await publishedPost(writer.id);
    await prisma.userConnection.create({ data: { requesterId: blocker.id, addresseeId: writer.id, status: 'blocked' } });
    const { comment } = await engagement.addComment(
      writer.id,
      postId,
      `Thanks @${friend.username}, @${blocker.username} and @no_such_person_here, mail me at me@example.com.`,
    );
    expect(comment.mentions).toEqual([friend.username]);
  });

  it('pages top-level comments with a cursor', async () => {
    const author = await person();
    const postId = await publishedPost(author.id);
    for (const n of [1, 2, 3]) await engagement.addComment(author.id, postId, `Comment ${n}`);

    const first = await engagement.comments(author.id, postId, undefined, 2);
    expect(first.comments.map((x) => x.body)).toEqual(['Comment 1', 'Comment 2']);
    expect(first.nextCursor).toEqual(expect.any(String));
    const second = await engagement.comments(author.id, postId, first.nextCursor ?? undefined, 2);
    expect(second.comments.map((x) => x.body)).toEqual(['Comment 3']);
    expect(second.nextCursor).toBeNull();
    await expect(engagement.comments(author.id, postId, 'garbage')).rejects.toMatchObject({ status: 400 });
  });
});
