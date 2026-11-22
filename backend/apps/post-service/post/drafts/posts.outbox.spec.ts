import { jest } from '@jest/globals';

import type { PrismaService } from '../../../../libs/database/postgres/prisma.service';
import type { RbacService } from '../../../identity-service/auth/rbac/rbac.service';
import type { PostAccessService } from '../attachments/post-access.service';
import type { EventOutboxService } from '../../../../libs/events/event-outbox.service';
import { SUBJECT_POST_DELETE, SUBJECT_POST_DRAFT, SUBJECT_POST_PUBLISHED } from '../../../../libs/contracts/events';
import { PostsService } from './posts.service';

function build() {
  const tx = {
    post: {
      create: jest.fn<(args: unknown) => Promise<any>>(),
      update: jest.fn<(args: unknown) => Promise<any>>(),
      updateMany: jest.fn<(args: unknown) => Promise<any>>(),
      findFirst: jest.fn<(args: unknown) => Promise<any>>(),
      findUniqueOrThrow: jest.fn<(args: unknown) => Promise<any>>(),
    },
    creditLedger: { create: jest.fn<(args: unknown) => Promise<any>>() },
    alertMatchJob: { upsert: jest.fn<(args: unknown) => Promise<any>>() },
    orgFanoutJob: { upsert: jest.fn<(args: unknown) => Promise<any>>() },
    $queryRaw: jest.fn<(args: unknown) => Promise<any>>(),
    $executeRaw: jest.fn<(args: unknown) => Promise<any>>(),
  };
  const prisma = {
    post: { update: jest.fn<(args: unknown) => Promise<any>>() },
    $transaction: jest.fn(async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx)),
  } as unknown as PrismaService;
  const rbac = {
    loadAccount: jest.fn<(id: string) => Promise<any>>(),
  } as unknown as RbacService;
  const access = {
    findManageablePost: jest.fn<(userId: string, postId: string) => Promise<any>>(),
    findDeletablePost: jest.fn<(userId: string, postId: string) => Promise<any>>(),
  } as unknown as PostAccessService;
  const events = { add: jest.fn<(event: unknown, db: unknown) => Promise<string>>() } as unknown as EventOutboxService;
  const service = new PostsService(prisma, rbac, access, undefined, undefined, undefined, events);
  return { service, prisma, tx, rbac, access, events };
}

describe('PostsService outbox events', () => {
  it('emits draft event when creating draft', async () => {
    const { service, rbac, tx, events } = build();
    (rbac.loadAccount as any).mockResolvedValue({ accountType: 'individual', accountState: 'active' });
    tx.post.create.mockResolvedValue({
      id: 'post-1', accountType: 'individual', accountId: 'u1', authorId: 'u1',
      postType: 'ug_stem_project', title: 'T', body: 'B', details: {}, status: 'draft',
      version: 1, publishedAt: null, createdAt: new Date(), updatedAt: new Date(), deletedAt: null,
    });

    await service.createDraft('u1', { postType: 'ug_stem_project', title: 'T', body: 'B' } as any);

    expect(events.add).toHaveBeenCalledWith(
      { subject: SUBJECT_POST_DRAFT, payload: { postId: 'post-1' } },
      tx,
    );
  });

  it('emits delete event when deleting post', async () => {
    const { service, access, tx, events } = build();
    (access.findDeletablePost as any).mockResolvedValue({ id: 'post-1' });
    tx.post.update.mockResolvedValue({});

    await service.deletePost('u1', 'post-1');

    expect(events.add).toHaveBeenCalledWith(
      { subject: SUBJECT_POST_DELETE, payload: { postId: 'post-1' } },
      tx,
    );
  });
});
