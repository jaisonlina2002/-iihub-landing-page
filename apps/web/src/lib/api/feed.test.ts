import {
  fetchPublishedFeed,
  fetchMyFeed,
  parseFeedPage,
  parseMyFeedPage,
  feedTags,
  parseFeedCounts,
  FEED_DOMAIN_IDS,
  type FeedPost,
} from './feed';

jest.mock('@/lib/api/client', () => ({
  ApiError: class extends Error {
    readonly status?: number;
    constructor(message: string, options: { status?: number } = {}) {
      super(message);
      this.status = options.status;
    }
  },
  apiClient: { get: jest.fn() },
}));

import { ApiError, apiClient } from '@/lib/api/client';

const get = apiClient.get as jest.Mock;

const post = (overrides: Partial<FeedPost> = {}): FeedPost => ({
  id: 'p1',
  postType: 'hackathon',
  accountType: 'individual',
  title: 'My hackathon',
  excerpt: 'Short body.',
  tags: ['ai'],
  publishedAt: '2026-10-30T10:00:00.000Z',
  author: { displayName: 'Asha Rao', avatarUrl: null, logoUrl: null, verified: false },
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
      const orgPost = post({ title: null, excerpt: null, tags: null, accountType: 'organization', author: { displayName: 'Acme Labs', avatarUrl: null, logoUrl: null, verified: true } });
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
      await expect(fetchPublishedFeed(20, 0)).resolves.toEqual({ status: 'unreachable', message: 'Unexpected error' });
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
          author: { displayName: 'Acme Labs', avatarUrl: null, logoUrl: 'https://cdn.test/acme.png', verified: true },
        }),
      ],
    };
    const page = parseFeedPage(raw);
    expect(page?.posts[0].author).toEqual({
      displayName: 'Acme Labs',
      avatarUrl: null,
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
        posts: [{ ...post(), author: { displayName: 'Acme', avatarUrl: null, logoUrl: 7 } }],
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
      await expect(fetchMyFeed(20)).resolves.toEqual({ status: 'unreachable', message: 'Unexpected error' });
    });

    it('answers unknown when the body does not parse, never half a page', async () => {
      get.mockResolvedValueOnce({ data: { posts: [{ id: 'nope' }], nextCursor: null } });
      await expect(fetchMyFeed(20)).resolves.toEqual({ status: 'unknown' });
    });
  });
});
