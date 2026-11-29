import { describe, expect, it, jest } from '@jest/globals';

import {
  FEED_ERRORS,
  FeedService,
  decodeCursor,
  encodeCursor,
} from './feed.service';

/**
 * The feed page's contract, without a database: which rows each scope asks
 * for, how the account=mine cursor walks them, when a cursor is refused, and
 * what the author of a post is claimed to be. The HTTP-level checks live in
 * posts.integration.spec.ts; these are the decisions behind them.
 */

type Row = {
  id: string;
  postType: string;
  accountType: string;
  accountId: string;
  title: string | null;
  body: string | null;
  details: unknown;
  publishedAt: Date | null;
  author: { fullName: string; avatarUrl: string | null };
};

const uuid = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;

const row = (over: Partial<Row> = {}): Row => ({
  id: uuid(1),
  postType: 'hackathon',
  accountType: 'individual',
  accountId: 'u-viewer',
  title: 'A post',
  body: null,
  details: {},
  publishedAt: new Date('2026-11-05T10:00:00.000Z'),
  author: { fullName: 'Asha Rao', avatarUrl: null },
  ...over,
});

const emptyStats = (ids: string[]) =>
  new Map(
    ids.map((id) => [id, { likes: 0, comments: 0, reshares: 0, liked: false, reshared: false }]),
  );

const make = () => {
  const prisma = {
    // The viewer's institution scope (post-visibility): none, so every post read here is public.
    institutionAssociation: { findMany: async () => [] }, institutionMember: { findMany: async () => [] },
    post: {
      findMany: jest.fn<(args: unknown) => Promise<Row[]>>(),
      count: jest.fn<(args: unknown) => Promise<number>>(),
      findFirst: jest.fn<(args: unknown) => Promise<Row | null>>(),
    },
    user: { findMany: jest.fn<(args: unknown) => Promise<unknown[]>>() },
    organization: { findMany: jest.fn<(args: unknown) => Promise<unknown[]>>() },
    institution: { findMany: jest.fn<(args: unknown) => Promise<unknown[]>>() },
  };
  const attachments = {
    attachmentsFor: jest.fn<(ids: string[]) => Promise<Map<string, never>>>(),
    listForFeed: jest.fn<(postId: string) => Promise<never[]>>(),
    downloadForFeed: jest.fn<(postId: string, attachmentId: string, viewerId: string) => Promise<unknown>>(),
    displayForFeed: jest.fn<(postId: string, attachmentId: string, viewerId: string, width: number) => Promise<unknown>>(),
  };
  const engagement = {
    statsFor: jest.fn<(ids: string[]) => Promise<ReturnType<typeof emptyStats>>>(),
    statsOne: jest.fn<
      (postId: string, viewerId: string) => Promise<ReturnType<typeof emptyStats> extends Map<string, infer V> ? V : never>
    >(),
    // The feed asks which of these posts the reader has already applied to,
    // so the one-click Apply on an opening comes back dimmed.
    appliedPosts: jest.fn<(viewerId: string, postIds: string[]) => Promise<Set<string>>>(),
  };
  const rbac = {
    loadAccount: jest.fn<(id: string) => Promise<unknown>>(),
    findActiveOrgMembership: jest.fn<(id: string) => Promise<unknown>>(),
    findActiveInstitutionMembership: jest.fn<(id: string) => Promise<unknown>>(),
  };
  // The NDA gate: an empty map means nothing on the page is gated, which is
  // the contract every existing test here assumes.
  const nda = {
    statesFor: jest.fn<(viewerId: string, rows: unknown[]) => Promise<Map<string, never>>>(),
    state: jest.fn<(viewerId: string, post: unknown) => Promise<string>>(),
    unlocks: jest.fn<(viewerId: string, post: unknown) => Promise<boolean>>(),
  };

  const service = new FeedService(
    prisma as never,
    attachments as never,
    engagement as never,
    rbac as never,
    nda as never,
  );

  beforeEach(() => {
    prisma.post.findMany.mockReset();
    prisma.post.count.mockReset();
    prisma.post.findFirst.mockReset();
    prisma.user.findMany.mockReset();
    prisma.organization.findMany.mockReset();
    prisma.institution.findMany.mockReset();
    attachments.attachmentsFor.mockReset();
    attachments.listForFeed.mockReset();
    attachments.downloadForFeed.mockReset();
    attachments.displayForFeed.mockReset();
    engagement.statsFor.mockReset();
    engagement.statsOne.mockReset();
    engagement.appliedPosts.mockReset();
    rbac.loadAccount.mockReset();
    rbac.findActiveOrgMembership.mockReset();
    rbac.findActiveInstitutionMembership.mockReset();
    nda.statesFor.mockReset();
    nda.state.mockReset();
    nda.unlocks.mockReset();

    prisma.post.findMany.mockResolvedValue([]);
    prisma.post.count.mockResolvedValue(0);
    prisma.user.findMany.mockResolvedValue([]);
    prisma.organization.findMany.mockResolvedValue([]);
    prisma.institution.findMany.mockResolvedValue([]);
    attachments.attachmentsFor.mockResolvedValue(new Map() as never);
    attachments.listForFeed.mockResolvedValue([] as never);
    engagement.statsFor.mockImplementation(async (ids: string[]) => emptyStats(ids));
    engagement.statsOne.mockImplementation(async () =>
      ({ likes: 0, comments: 0, reshares: 0, liked: false, reshared: false }) as never,
    );
    engagement.appliedPosts.mockImplementation(async () => new Set<string>());
    nda.statesFor.mockResolvedValue(new Map() as never);
    nda.state.mockResolvedValue('none' as never);
    nda.unlocks.mockResolvedValue(true);
    rbac.loadAccount.mockResolvedValue({ accountType: 'individual', accountState: 'active' });
    rbac.findActiveOrgMembership.mockResolvedValue(null);
    rbac.findActiveInstitutionMembership.mockResolvedValue(null);
  });

  const findManyArgs = (call = 0) =>
    prisma.post.findMany.mock.calls[call][0] as {
      where: Record<string, unknown>;
      take: number;
      skip?: number;
      orderBy: unknown;
    };

  return { prisma, attachments, engagement, rbac, nda, service, findManyArgs };
};

describe('FeedService.page - the global feed (unchanged contract)', () => {
  const g = make();

  it('still pages by offset, orders newest first and answers with the count', async () => {
    g.prisma.post.findMany.mockResolvedValue([row()]);
    g.prisma.post.count.mockResolvedValue(7);

    await expect(g.service.page('viewer-1', { limit: 20, offset: 40 })).resolves.toEqual({
      posts: [expect.objectContaining({ id: uuid(1) })],
      total: 7,
    });

    const args = g.findManyArgs();
    // Published, not deleted, and (a viewer in no institution) public only.
    expect(args.where).toEqual({ status: 'published', deletedAt: null, AND: [{ audience: 'public' }] });
    expect(args.orderBy).toEqual([{ publishedAt: 'desc' }, { id: 'desc' }]);
    expect(args.take).toBe(20);
    expect(args.skip).toBe(40);
  });

  it('refuses a cursor that was not asked for within account=mine', async () => {
    const cursor = encodeCursor({ publishedAt: new Date(), id: uuid(2) });
    await expect(g.service.page('viewer-1', { cursor })).rejects.toThrow(FEED_ERRORS.CURSOR_SCOPE);
    expect(g.prisma.post.findMany).not.toHaveBeenCalled(); // refused before any query

    // The same cursor inside account=mine is legitimate: it pages normally.
    await expect(g.service.page('viewer-1', { cursor, account: 'mine' })).resolves.toMatchObject({
      posts: [],
    });
    expect(g.prisma.post.findMany).toHaveBeenCalledTimes(1); // only the mine call ran
  });

  it('carries the logo and the real verification of the posting body, and nothing for a person', async () => {
    g.prisma.post.findMany.mockResolvedValue([
      row({ id: uuid(3), accountType: 'organization', accountId: 'o-1' }),
      row({ id: uuid(4) }),
    ]);
    g.prisma.organization.findMany.mockResolvedValue([
      { id: 'o-1', legalName: 'Acme Labs', logoUrl: 'https://cdn.test/acme.png', verified: true },
    ]);
    g.prisma.user.findMany.mockResolvedValue([
      { id: 'u-viewer', fullName: 'Asha Rao', avatarUrl: 'https://cdn.test/asha.png' },
    ]);

    const { posts } = (await g.service.page('viewer-1', {})) as { posts: { author: unknown }[] };

    expect(posts[0].author).toEqual({
      displayName: 'Acme Labs',
      avatarUrl: null,
      // An organisation has no profile page, so no handle.
      username: null,
      logoUrl: 'https://cdn.test/acme.png',
      verified: true,
    });
    expect(posts[1].author).toEqual({
      displayName: 'Asha Rao',
      avatarUrl: 'https://cdn.test/asha.png',
      logoUrl: null,
      profile: null,
      verified: false,
    });
  });

  it('claims no logo and no verification when the account row itself is gone', async () => {
    g.prisma.post.findMany.mockResolvedValue([row({ accountType: 'institution', accountId: 'i-gone' })]);
    g.prisma.institution.findMany.mockResolvedValue([]);

    const { posts } = (await g.service.page('viewer-1', {})) as { posts: { author: unknown }[] };
    expect(posts[0].author).toEqual({
      displayName: 'Asha Rao',
      avatarUrl: null,
      logoUrl: null,
      verified: false,
    });
  });
});

describe('FeedService.page - account=mine', () => {
  const g = make();

  it('asks for one account\'s published rows and never runs a count(*)', async () => {
    g.prisma.post.findMany.mockResolvedValue([row()]);

    await expect(g.service.page('u-1', { account: 'mine' })).resolves.toEqual({
      posts: [expect.objectContaining({ id: uuid(1) })],
      nextCursor: null,
    });

    const args = g.findManyArgs();
    expect(args.where).toMatchObject({
      accountType: 'individual',
      accountId: 'u-1',
      status: 'published',
      deletedAt: null,
    });
    expect(args.take).toBe(21); // page + the one row that answers "more?"
    expect(args.skip).toBeUndefined();
    expect(g.prisma.post.count).not.toHaveBeenCalled();
  });

  it('reads an organisation\'s feed through an active membership, admin or not', async () => {
    g.rbac.loadAccount.mockResolvedValue({ accountType: 'organization', accountState: 'active' });
    g.rbac.findActiveOrgMembership.mockResolvedValue({ orgId: 'o-9' });

    await g.service.page('u-1', { account: 'mine' });

    expect(g.findManyArgs().where).toMatchObject({
      accountType: 'organization',
      accountId: 'o-9',
    });
    expect(g.rbac.findActiveOrgMembership).toHaveBeenCalledWith('u-1');
    expect(g.rbac.findActiveOrgMembership.mock.calls[0]).toBeDefined();
  });

  it('reads an institution\'s feed through an active membership', async () => {
    g.rbac.loadAccount.mockResolvedValue({ accountType: 'institution', accountState: 'active' });
    g.rbac.findActiveInstitutionMembership.mockResolvedValue({ institutionId: 'i-7' });

    await g.service.page('u-1', { account: 'mine' });

    expect(g.findManyArgs().where).toMatchObject({
      accountType: 'institution',
      accountId: 'i-7',
    });
  });

  it('refuses rather than showing an empty page when there is no account to read', async () => {
    // A deleted user (no row at all)...
    g.rbac.loadAccount.mockResolvedValue(null);
    await expect(g.service.page('u-1', { account: 'mine' })).rejects.toThrow(FEED_ERRORS.NO_ACCOUNT);

    // ...an organisation account that is not active...
    g.rbac.loadAccount.mockResolvedValue({ accountType: 'organization', accountState: 'suspended' });
    await expect(g.service.page('u-1', { account: 'mine' })).rejects.toThrow(FEED_ERRORS.NO_ACCOUNT);

    // ...and an active organisation account with no membership row left.
    g.rbac.loadAccount.mockResolvedValue({ accountType: 'organization', accountState: 'active' });
    g.rbac.findActiveOrgMembership.mockResolvedValue(null);
    await expect(g.service.page('u-1', { account: 'mine' })).rejects.toThrow(FEED_ERRORS.NO_ACCOUNT);

    expect(g.prisma.post.findMany).not.toHaveBeenCalled();
  });

  it('hands out a cursor when - and only when - a next page exists', async () => {
    const newest = row({ id: uuid(5), publishedAt: new Date('2026-11-05T12:00:00.000Z') });
    const second = row({ id: uuid(6), publishedAt: new Date('2026-11-05T11:00:00.000Z') });
    const beyond = row({ id: uuid(7), publishedAt: new Date('2026-11-05T10:00:00.000Z') });
    g.prisma.post.findMany.mockResolvedValue([newest, second, beyond]); // limit 2, asked 3

    const page = (await g.service.page('u-1', { account: 'mine', limit: 2 })) as {
      posts: { id: string }[];
      nextCursor: string | null;
    };

    expect(page.posts.map((p) => p.id)).toEqual([uuid(5), uuid(6)]); // the extra row is dropped
    expect(page.nextCursor).toBe(
      encodeCursor({ publishedAt: second.publishedAt as Date, id: second.id }),
    );
  });

  it('walks on from the cursor: strictly after (published_at, id), no repeats', async () => {
    const second = row({ id: uuid(6), publishedAt: new Date('2026-11-05T11:00:00.000Z') });
    const third = row({ id: uuid(7), publishedAt: new Date('2026-11-05T10:00:00.000Z') });
    // limit 1 asks for 2 rows: `second` is served, `third` proves there is more.
    g.prisma.post.findMany.mockResolvedValue([second, third]);

    const first = (await g.service.page('u-1', { account: 'mine', limit: 1 })) as {
      nextCursor: string | null;
    };
    expect(first.nextCursor).not.toBeNull();

    await g.service.page('u-1', { account: 'mine', limit: 1, cursor: first.nextCursor as string });

    expect(g.findManyArgs(1).where).toMatchObject({
      accountType: 'individual',
      accountId: 'u-1',
      OR: [
        { publishedAt: { lt: second.publishedAt } },
        { publishedAt: second.publishedAt, id: { lt: second.id } },
      ],
    });
  });

  it('answers "no more" with a null cursor once the account runs out', async () => {
    g.prisma.post.findMany.mockResolvedValue([row()]); // fewer rows than limit + 1
    const page = (await g.service.page('u-1', { account: 'mine' })) as { nextCursor: string | null };
    expect(page.nextCursor).toBeNull();
  });

  it('refuses a cursor this endpoint did not hand out', async () => {
    await expect(
      g.service.page('u-1', { account: 'mine', cursor: '@@not a cursor@@' }),
    ).rejects.toThrow(FEED_ERRORS.CURSOR);
    await expect(
      g.service.page('u-1', { account: 'mine', cursor: Buffer.from('nope').toString('base64url') }),
    ).rejects.toThrow(FEED_ERRORS.CURSOR);
  });
});

describe('feed page cursors', () => {
  it('round-trips the last row of a page', () => {
    const at = new Date('2026-11-05T10:20:30.123Z');
    const cursor = encodeCursor({ publishedAt: at, id: uuid(9) });
    expect(decodeCursor(cursor)).toEqual({ publishedAt: at, id: uuid(9) });
    // Opaque: nothing readable in it.
    expect(Buffer.from(cursor, 'base64url').toString('utf8')).toContain('|');
  });

  it('refuses anything that is not a cursor, never silently page one', () => {
    expect(() => decodeCursor('')).toThrow(FEED_ERRORS.CURSOR);
    expect(() => decodeCursor('bm90LWEtY3Vyc29y')).toThrow(FEED_ERRORS.CURSOR);
    expect(() => decodeCursor(Buffer.from('|').toString('base64url'))).toThrow(FEED_ERRORS.CURSOR);
    expect(() =>
      decodeCursor(Buffer.from(`${Date.now()}|not-a-uuid`).toString('base64url')),
    ).toThrow(FEED_ERRORS.CURSOR);
    expect(() =>
      decodeCursor(Buffer.from(`9999999999999999999999|${uuid(1)}`).toString('base64url')),
    ).toThrow(FEED_ERRORS.CURSOR);
  });
});

describe('FeedService - the NDA gate (objective #5)', () => {
  const g = make();

  const GATED_DETAILS = {
    accessPolicy: 'NDA_REQUIRED',
    institution: 'IIT Bombay',
    documentPdfUrl: 'https://files.example/secret.pdf',
    githubRepoUrl: 'https://github.com/x/secret',
  };

  const gatedRow = (over: Partial<Row> = {}) =>
    row({
      id: uuid(3),
      postType: 'ug_stem_project', // Research category - eligible for the NDA gate
      body: 'The sensitive technical description.',
      details: GATED_DETAILS,
      ...over,
    });

  it('a locked card keeps title and facts but carries no excerpt, links or files', async () => {
    g.prisma.post.findMany.mockResolvedValue([gatedRow({ authorId: 'author-1' } as Partial<Row>)]);
    g.nda.statesFor.mockResolvedValue(new Map([[uuid(3), 'none']]) as never);
    g.attachments.attachmentsFor.mockResolvedValue(
      new Map([[uuid(3), [{ id: 'att-1', scanStatus: 'clean' } as never]]]) as never,
    );

    const page = (await g.service.page('viewer-1', { limit: 20 })) as unknown as {
      posts: Array<Record<string, unknown>>;
    };
    const post = page.posts[0];

    expect(post['gated']).toBe(true);
    expect(post['ndaState']).toBe('none');
    expect(post['excerpt']).toBeNull();
    expect(post['attachments']).toEqual([]);
    expect(post['attachmentCount']).toBe(0);
    expect(post['coverId']).toBeNull();
    // The card's own facts survive; the file links do not.
    expect(post['details']).toEqual({ accessPolicy: 'NDA_REQUIRED', institution: 'IIT Bombay' });
    expect(post['title']).toBe('A post');
  });

  it('an approved agreement (or managing the post) serves the full card', async () => {
    g.prisma.post.findMany.mockResolvedValue([gatedRow({ authorId: 'author-1' } as Partial<Row>)]);
    g.nda.statesFor.mockResolvedValue(new Map([[uuid(3), 'approved']]) as never);
    g.attachments.attachmentsFor.mockResolvedValue(
      new Map([[uuid(3), [{ id: 'att-1', scanStatus: 'clean' } as never]]]) as never,
    );

    const page = (await g.service.page('viewer-1', { limit: 20 })) as unknown as {
      posts: Array<Record<string, unknown>>;
    };
    const post = page.posts[0];

    expect(post['ndaState']).toBe('approved');
    expect(post['excerpt']).toBe('The sensitive technical description.');
    expect(post['attachmentCount']).toBe(1);
    expect(post['details']).toEqual(GATED_DETAILS);
  });

  it('an ungated post reports gated=false with no agreement lookup', async () => {
    g.prisma.post.findMany.mockResolvedValue([row({ authorId: 'author-1' } as Partial<Row>)]);
    // statesFor filters on isNdaGated itself, so an all-ungated page comes
    // back as an empty map without touching the agreements table.
    g.nda.statesFor.mockResolvedValue(new Map() as never);

    const page = (await g.service.page('viewer-1', { limit: 20 })) as unknown as {
      posts: Array<Record<string, unknown>>;
    };
    expect(page.posts[0]['gated']).toBe(false);
    expect(page.posts[0]['ndaState']).toBe('none');
    expect(page.posts[0]['excerpt']).toBeNull(); // body was null in the fixture, not gated away
    expect(g.nda.statesFor).toHaveBeenCalledWith('viewer-1', [expect.objectContaining({ id: uuid(1) })]);
  });

  it('the detail view withholds the body until the agreement is approved', async () => {
    const post = {
      ...gatedRow({ authorId: 'author-1' } as Partial<Row>),
      status: 'published',
      deletedAt: null,
    };
    g.prisma.post.findFirst.mockResolvedValue(post as never);
    g.nda.state.mockResolvedValue('pending' as never);

    const locked = await g.service.detail('viewer-1', uuid(3));
    expect(locked.post.body).toBeNull();
    expect(locked.post.ndaState).toBe('pending');
    expect(locked.post.details).toEqual({ accessPolicy: 'NDA_REQUIRED', institution: 'IIT Bombay' });

    g.nda.state.mockResolvedValue('approved' as never);
    const open = await g.service.detail('viewer-1', uuid(3));
    expect(open.post.body).toBe('The sensitive technical description.');
    expect(open.post.details).toEqual(GATED_DETAILS);
  });

  it('a locked viewer gets 403 on the file route, an approved one goes through', async () => {
    g.prisma.post.findFirst.mockResolvedValue({
      id: uuid(3),
      postType: 'ug_stem_project',
      accountType: 'individual',
      accountId: 'author-1',
      status: 'published',
      deletedAt: null,
      details: GATED_DETAILS,
    } as never);

    g.nda.unlocks.mockResolvedValue(false);
    await expect(g.service.downloadAttachment('viewer-1', uuid(3), 'att-1')).rejects.toThrow(
      'behind an NDA',
    );
    expect(g.attachments.downloadForFeed).not.toHaveBeenCalled();

    g.nda.unlocks.mockResolvedValue(true);
    g.attachments.downloadForFeed.mockResolvedValue({ bytes: 'x' } as never);
    await expect(g.service.downloadAttachment('viewer-1', uuid(3), 'att-1')).resolves.toEqual({
      bytes: 'x',
    });
    expect(g.attachments.downloadForFeed).toHaveBeenCalledWith(uuid(3), 'att-1', 'viewer-1');
  });

  it('a display image uses the same published/NDA checks and asks for the requested width', async () => {
    g.prisma.post.findFirst.mockResolvedValue({
      id: uuid(3),
      postType: 'ug_stem_project',
      accountType: 'individual',
      accountId: 'author-1',
      status: 'published',
      deletedAt: null,
      details: GATED_DETAILS,
    } as never);
    g.nda.unlocks.mockResolvedValue(false);
    await expect(g.service.displayAttachmentImage('viewer-1', uuid(3), 'att-1', 480)).rejects.toThrow(
      'behind an NDA',
    );
    expect(g.attachments.displayForFeed).not.toHaveBeenCalled();

    g.nda.unlocks.mockResolvedValue(true);
    g.attachments.displayForFeed.mockResolvedValue({ content: Buffer.from('x'), contentType: 'image/webp', sizeBytes: 1 });
    await expect(g.service.displayAttachmentImage('viewer-1', uuid(3), 'att-1', 480)).resolves.toEqual({
      content: Buffer.from('x'), contentType: 'image/webp', sizeBytes: 1,
    });
    expect(g.attachments.displayForFeed).toHaveBeenCalledWith(uuid(3), 'att-1', 'viewer-1', 480);
  });
});
