import {
  fetchPublishedFeed,
  fetchMyFeed,
  parseFeedPage,
  parseMyFeedPage,
  feedTags,
  parseFeedCounts,
  FEED_DOMAIN_IDS,
  attachmentImageUrl,
  attachmentSrcSet,
  type FeedPost,
} from './feed';

jest.mock('@/shared/api-client/client', () => ({
  ApiError: class extends Error {
    readonly status?: number;
    constructor(message: string, options: { status?: number } = {}) {
      super(message);
      this.status = options.status;
    }
  },
  apiClient: { get: jest.fn() },
  // The modules under test turn any failure into a message to show.
  getErrorMessage: (error: unknown) => (error instanceof Error ? error.message : 'Something went wrong.'),
}));

import { ApiError, apiClient } from '@/shared/api-client/client';

const get = apiClient.get as jest.Mock;

const post = (overrides: Partial<FeedPost> = {}): FeedPost => ({
  id: 'p1',
  postType: 'hackathon',
  accountType: 'individual',
  title: 'My hackathon',
  excerpt: 'Short body.',
  tags: ['ai'],
  publishedAt: '2026-10-30T10:00:00.000Z',
  author: { displayName: 'Asha Rao', avatarUrl: null, username: 'asha.rao', logoUrl: null, verified: false },
  details: {},
  stats: { likes: 0, comments: 0, reshares: 0, liked: false, reshared: false },
  attachmentCount: 0,
  coverId: null,
  ...overrides,
});

describe('feed client (M2-5-PST-09)', () => {
  describe('parseFeedPage: contract mismatches land on unknown, never on guessed posts', () => {
    const good = { posts: [post()], total: 1 };

    it('accepts the agreed shape, including an empty list', () => {
      expect(parseFeedPage(good)).toEqual(good);
      expect(parseFeedPage({ posts: [], total: 0 })).toEqual({ posts: [], total: 0 });
    });

    it('reads the server’s mine flag as a plain boolean, and none when absent', () => {
      // The server's own currentUserId === post.authorId, for this reader only.
      expect(parseFeedPage({ posts: [{ ...post(), mine: true }], total: 1 })?.posts[0]?.mine).toBe(true);
      expect(parseFeedPage({ posts: [{ ...post(), mine: false }], total: 1 })?.posts[0]?.mine).toBe(false);
      // An older server sends none: no post is ever treated as the reader's.
      expect(parseFeedPage(good)?.posts[0]?.mine).toBeUndefined();
      // A wrong-shaped value reads as false, never as "this is mine".
      expect(parseFeedPage({ posts: [{ ...post(), mine: 'yes' }], total: 1 })?.posts[0]?.mine).toBe(false);
    });

    it('reads the NDA gate: gated as a plain boolean, ndaState from its five values only', () => {
      const one = (extra: Record<string, unknown>) => parseFeedPage({ posts: [{ ...post(), ...extra }], total: 1 })?.posts[0];
      // The server withholds a gated post's body/files; gated drives the lock card.
      expect(one({ gated: true, ndaState: 'none' })).toMatchObject({ gated: true, ndaState: 'none' });
      expect(one({ gated: false, ndaState: 'approved' })).toMatchObject({ gated: false, ndaState: 'approved' });
      for (const state of ['pending', 'revoked', 'owner']) {
        expect(one({ gated: true, ndaState: state })?.ndaState).toBe(state);
      }
      // An older server sends neither: read as not gated, local record may speak.
      expect(good).toEqual(parseFeedPage(good));
      expect(one({})?.gated).toBeUndefined();
      expect(one({})?.ndaState).toBeUndefined();
      // Mistyped values fall back to the safe reading: not gated (the body
      // is withheld server-side regardless), state absent so the local
      // record never claims an approval the server did not send.
      expect(one({ gated: 'yes' })?.gated).toBe(false);
      expect(one({ gated: true, ndaState: 'unlocked' })?.ndaState).toBeUndefined();
      expect(one({ gated: true, ndaState: 42 })?.ndaState).toBeUndefined();
    });

    it('reads the attachment list: scan status becomes the clean flag, junk is dropped', () => {
      const attachments = [
        { id: 'a1', fileName: 'field.png', contentType: 'image/png', sizeBytes: 2048, scanStatus: 'clean' },
        { id: 'a2', fileName: 'brief.pdf', contentType: 'application/pdf', sizeBytes: 1536 * 1024, scanStatus: 'pending' },
        { id: 'a3', fileName: 'design.pdf', contentType: 'application/pdf', sizeBytes: 100, scanStatus: 'clean', access: 'on_request' },
        { junk: true },
      ];
      // Only a file the virus scan passed comes back `clean`, which is what
      // the card draws; a junk entry is dropped, never guessed at. `access`
      // is open unless the server says on_request (older servers send none).
      expect(parseFeedPage({ posts: [{ ...post(), attachments }], total: 1 })?.posts[0]?.attachments).toEqual([
        { id: 'a1', fileName: 'field.png', contentType: 'image/png', sizeBytes: 2048, clean: true, scanStatus: 'clean', access: 'open' },
        { id: 'a2', fileName: 'brief.pdf', contentType: 'application/pdf', sizeBytes: 1536 * 1024, clean: false, scanStatus: 'pending', access: 'open' },
        { id: 'a3', fileName: 'design.pdf', contentType: 'application/pdf', sizeBytes: 100, clean: true, scanStatus: 'clean', access: 'on_request' },
      ]);
    });

    it('keeps an absent or wrong-shaped attachment list absent, so the card falls back to its cover', () => {
      // An older server sends none: the card keeps the cover + count path.
      expect(parseFeedPage(good)?.posts[0]?.attachments).toBeUndefined();
      expect(
        parseFeedPage({ posts: [{ ...post(), attachments: 'nope' as unknown as never }], total: 1 })?.posts[0]?.attachments,
      ).toBeUndefined();
      expect(parseFeedPage({ posts: [{ ...post(), attachments: [] }], total: 1 })?.posts[0]?.attachments).toEqual([]);
    });

    it('reads the embedded author profile: object when public, null when private, none when absent', () => {
      const withProfile = (profile: unknown) => ({
        posts: [{ ...post(), author: { ...post().author, profile } }],
        total: 1,
      });
      // A public profile comes through field by field; junk inside a field
      // degrades to null/empty, never fails the whole page.
      const profile = {
        id: 'u-1',
        username: 'asha.r',
        bio: 'Builds soil sensors',
        location: 'Patna',
        skills: ['IoC', 7, ''],
        portfolioUrl: 'https://asha.dev',
        socialLinks: { linkedin: 'https://linkedin.com/in/asha', site: 'http://insecure' },
        roles: ['Student & Researcher'],
        institution: 'IIT Patna',
        verified: true,
      };
      expect(parseFeedPage(withProfile(profile))?.posts[0]?.author.profile).toEqual({
        id: 'u-1',
        username: 'asha.r',
        bio: 'Builds soil sensors',
        location: 'Patna',
        skills: ['IoC'],
        portfolioUrl: 'https://asha.dev',
        socialLinks: { linkedin: 'https://linkedin.com/in/asha' },
        roles: ['Student & Researcher'],
        institution: 'IIT Patna',
        verified: true,
        education: [],
        experience: [],
        certifications: [],
      });
      // Private: the server's null is kept, so the drawer can say so.
      expect(parseFeedPage(withProfile(null))?.posts[0]?.author.profile).toBeNull();
      // Older server, organisation account, or junk: no block at all.
      expect(parseFeedPage(good)?.posts[0]?.author.profile).toBeUndefined();
      expect(parseFeedPage(withProfile('none'))?.posts[0]?.author.profile).toBeUndefined();
      expect(parseFeedPage(withProfile(5))?.posts[0]?.author.profile).toBeUndefined();
    });

    it('refuses a non-array of posts, a bad total, or anything not an object', () => {
      expect(parseFeedPage({ ...good, total: '1' })).toBeNull();
      expect(parseFeedPage({ ...good, total: -1 })).toBeNull();
      expect(parseFeedPage({ ...good, posts: 'none' })).toBeNull();
      expect(parseFeedPage({ posts: [post()] })).toBeNull();
      expect(parseFeedPage(null)).toBeNull();
      expect(parseFeedPage('ready')).toBeNull();
    });

    it('rejects the whole page when one post is broken', () => {
      expect(parseFeedPage({ ...good, posts: [post(), { id: 'p2' }] })).toBeNull();
      expect(parseFeedPage({ ...good, posts: [{ ...post(), accountType: 'team' }] })).toBeNull();
      expect(parseFeedPage({ ...good, posts: [{ ...post(), postType: 42 }] })).toBeNull();
      expect(parseFeedPage({ ...good, posts: [{ ...post(), title: 7 }] })).toBeNull();
      expect(parseFeedPage({ ...good, posts: [{ ...post(), excerpt: {} }] })).toBeNull();
      expect(parseFeedPage({ ...good, posts: [{ ...post(), publishedAt: '' }] })).toBeNull();
      expect(parseFeedPage({ ...good, posts: [{ ...post(), author: { displayName: '' } }] })).toBeNull();
      expect(parseFeedPage({ ...good, posts: [{ ...post(), author: { displayName: 'Ash', avatarUrl: 3 } }] })).toBeNull();
    });

    it('accepts what the contract allows: no title, no tags, org author without avatar', () => {
      const orgPost = post({ title: null, excerpt: null, tags: null, accountType: 'organization', author: { displayName: 'Acme Labs', avatarUrl: null, username: null, logoUrl: null, verified: true } });
      expect(parseFeedPage({ posts: [orgPost], total: 1 })).toEqual({ posts: [orgPost], total: 1 });
      // Tags as the create page saves them: a comma-joined string.
      expect(parseFeedPage({ ...good, posts: [{ ...post(), tags: 'ev,ct' }] })).toEqual({ ...good, posts: [{ ...post(), tags: 'ev,ct' }] });
    });
  });

  describe('fetchPublishedFeed: every failure keeps a distinct state', () => {
    it('asks one page with limit, offset and the filter pills, through the session cookie', async () => {
      get.mockResolvedValueOnce({ data: { posts: [], total: 0 } });
      await fetchPublishedFeed(20, 0, { domain: 'academic_research' });
      expect(get).toHaveBeenCalledWith('/api/feed?limit=20&offset=0&domain=academic_research');

      get.mockResolvedValueOnce({ data: { posts: [], total: 0 } });
      await fetchPublishedFeed(20, 40);
      expect(get).toHaveBeenLastCalledWith('/api/feed?limit=20&offset=40');
    });

    it('maps each failure onto its own state', async () => {
      get.mockRejectedValueOnce(new ApiError('gone', { status: 401 }));
      await expect(fetchPublishedFeed(20, 0)).resolves.toEqual({ status: 'expired' });

      get.mockRejectedValueOnce(new ApiError('bad', { status: 400 }));
      await expect(fetchPublishedFeed(20, 0)).resolves.toEqual({ status: 'unknown' });

      get.mockRejectedValueOnce(new ApiError('no', { status: 404 }));
      await expect(fetchPublishedFeed(20, 0)).resolves.toEqual({ status: 'unknown' });

      get.mockRejectedValueOnce(new ApiError('down', { status: 503 }));
      await expect(fetchPublishedFeed(20, 0)).resolves.toEqual({ status: 'error', message: 'down' });

      get.mockRejectedValueOnce(new ApiError('offline'));
      await expect(fetchPublishedFeed(20, 0)).resolves.toEqual({ status: 'unreachable', message: 'offline' });

      get.mockRejectedValueOnce(new Error('boom'));
      await expect(fetchPublishedFeed(20, 0)).resolves.toEqual({ status: 'unreachable', message: 'Something went wrong. Please try again.' });
    });

    it('answers unknown when the body does not parse, never half a page', async () => {
      get.mockResolvedValueOnce({ data: { posts: [{ id: 'nope' }] } });
      await expect(fetchPublishedFeed(20, 0)).resolves.toEqual({ status: 'unknown' });
    });
  });

  describe('feedTags and the domain ids', () => {
    it('reads tags whichever way they were saved', () => {
      expect(feedTags(post({ tags: ['a', 'b'] }))).toEqual(['a', 'b']);
      expect(feedTags(post({ tags: 'ev, ct' }))).toEqual(['ev', 'ct']);
      expect(feedTags(post({ tags: null }))).toEqual([]);
      expect(feedTags(post({ tags: 42 as unknown as string[] }))).toEqual([]);
    });

    it('lists the four domain ids in landing-content order, for the pills', () => {
      expect(FEED_DOMAIN_IDS).toEqual([
        'academic_research',
        'ventures_innovation',
        'talent_opportunities',
        'ecosystem_enablement',
      ]);
    });
  });
});

describe('feed counts (the filter pills)', () => {
  it('reads the totals per domain', () => {
    expect(parseFeedCounts({ total: 15, domains: { academic_research: 4, ventures_innovation: 3 } })).toEqual({
      total: 15,
      domains: { academic_research: 4, ventures_innovation: 3 },
    });
  });

  it('answers null for anything that is not whole counts, never invented numbers', () => {
    expect(parseFeedCounts(null)).toBeNull();
    expect(parseFeedCounts({ total: 'x', domains: {} })).toBeNull();
    expect(parseFeedCounts({ total: 3 })).toBeNull();
    expect(parseFeedCounts({ total: 3, domains: { a: -1 } })).toBeNull();
  });
});

describe('author identity: the tick and the logo come from the server', () => {
  const good = { posts: [post()], total: 1 };

  it('passes the body logo and its real verification through', () => {
    const raw = {
      ...good,
      posts: [
        post({
          accountType: 'organization',
          author: { displayName: 'Acme Labs', avatarUrl: null, username: null, logoUrl: 'https://cdn.test/acme.png', verified: true },
        }),
      ],
    };
    const page = parseFeedPage(raw);
    expect(page?.posts[0].author).toEqual({
      displayName: 'Acme Labs',
      avatarUrl: null,
      username: null,
      logoUrl: 'https://cdn.test/acme.png',
      verified: true,
    });
  });

  it('never claims a logo or a verification an older server did not send', () => {
    // An older server sends neither field: the honest default is no logo,
    // not verified - a missing field must never draw a tick.
    const legacy = {
      posts: [{ ...post(), author: { displayName: 'Acme Labs', avatarUrl: null } }],
      total: 1,
    };
    expect(parseFeedPage(legacy)?.posts[0].author).toEqual({
      displayName: 'Acme Labs',
      avatarUrl: null,
      username: null,
      logoUrl: null,
      verified: false,
    });
  });

  it('rejects a page whose verification claim is not even a boolean', () => {
    expect(
      parseFeedPage({
        ...good,
        posts: [{ ...post(), author: { displayName: 'Acme', avatarUrl: null, verified: 'yes' } }],
      }),
    ).toBeNull();
    expect(
      parseFeedPage({
        ...good,
        posts: [{ ...post(), author: { displayName: 'Acme', avatarUrl: null, username: null, logoUrl: 7 } }],
      }),
    ).toBeNull();
  });
});

describe('account=mine: the own-feed client', () => {
  describe('parseMyFeedPage: a cursor envelope, never a total', () => {
    const mine = (nextCursor: string | null) => ({ posts: [post()], nextCursor });

    it('accepts the agreed shape, with or without a next page', () => {
      expect(parseMyFeedPage(mine(null))).toEqual(mine(null));
      expect(parseMyFeedPage(mine('abc123'))).toEqual(mine('abc123'));
      expect(parseMyFeedPage({ posts: [], nextCursor: null })).toEqual({ posts: [], nextCursor: null });
    });

    it('refuses the global envelope: a total is not a cursor', () => {
      expect(parseMyFeedPage({ posts: [post()], total: 1 })).toBeNull();
      expect(parseMyFeedPage({ posts: [post()] })).toBeNull();
      expect(parseMyFeedPage({ posts: [], nextCursor: 42 })).toBeNull();
      expect(parseMyFeedPage(null)).toBeNull();
    });

    it('rejects the whole page when one post is broken', () => {
      expect(parseMyFeedPage({ posts: [{ id: 'nope' }], nextCursor: null })).toBeNull();
      expect(parseMyFeedPage({ posts: 'none', nextCursor: null })).toBeNull();
    });
  });

  describe('fetchMyFeed: every failure keeps a distinct state', () => {
    it('always scopes to mine, and carries the cursor only when there is one', async () => {
      get.mockResolvedValueOnce({ data: { posts: [], nextCursor: null } });
      await fetchMyFeed(20);
      expect(get).toHaveBeenCalledWith('/api/feed?account=mine&limit=20');

      get.mockResolvedValueOnce({ data: { posts: [], nextCursor: null } });
      await fetchMyFeed(20, 'abc123', { type: 'hackathon' });
      expect(get).toHaveBeenLastCalledWith('/api/feed?account=mine&limit=20&cursor=abc123&type=hackathon');
    });

    it('maps each failure onto its own state, like the global feed', async () => {
      get.mockRejectedValueOnce(new ApiError('gone', { status: 401 }));
      await expect(fetchMyFeed(20)).resolves.toEqual({ status: 'expired' });

      get.mockRejectedValueOnce(new ApiError('bad', { status: 400 }));
      await expect(fetchMyFeed(20)).resolves.toEqual({ status: 'unknown' });

      get.mockRejectedValueOnce(new ApiError('down', { status: 503 }));
      await expect(fetchMyFeed(20)).resolves.toEqual({ status: 'error', message: 'down' });

      get.mockRejectedValueOnce(new ApiError('offline'));
      await expect(fetchMyFeed(20)).resolves.toEqual({ status: 'unreachable', message: 'offline' });

      get.mockRejectedValueOnce(new Error('boom'));
      await expect(fetchMyFeed(20)).resolves.toEqual({ status: 'unreachable', message: 'Something went wrong. Please try again.' });
    });

    it('answers unknown when the body does not parse, never half a page', async () => {
      get.mockResolvedValueOnce({ data: { posts: [{ id: 'nope' }], nextCursor: null } });
      await expect(fetchMyFeed(20)).resolves.toEqual({ status: 'unknown' });
    });
  });
});

describe('attachment display images', () => {
  it('asks for a 480 or 960 WebP on the feed host, not the original file', () => {
    expect(attachmentImageUrl('p1', 'a1', 480)).toContain('/api/feed/p1/attachments/a1/image?width=480');
    expect(attachmentImageUrl('p1', 'a1', 960)).toContain('/api/feed/p1/attachments/a1/image?width=960');
    expect(attachmentSrcSet('p1', 'a1')).toContain('480w');
    expect(attachmentSrcSet('p1', 'a1')).toContain('960w');
  });
});
