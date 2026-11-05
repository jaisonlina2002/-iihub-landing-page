import { fireEvent, render, screen } from '@testing-library/react';
import type { FeedPost } from '@/lib/api/feed';
import type { OrgKind } from '@/lib/org/kind';

import OrgFeedPage from './page';
import { OrgSessionContext } from '@/components/org/org-session';

/**
 * The organisation workspace's feed (Phase 2, account=mine): the account's
 * own posts on the first tab — keyset cursor, no total, scoped server-side —
 * and the platform's global feed on "All posts" (offset + total + domain
 * pills). The own tab is named for the account kind. Every state renders
 * honestly, and the load-more a tab offers is the one its contract has: a
 * cursor for the own feed, the count for the global one. The clients behind
 * the page have their own tests (src/lib/api/feed.test.ts).
 */

interface OwnValues {
  posts: FeedPost[] | null;
  status: string;
  message?: string;
  nextCursor: string | null;
  loadingMore: boolean;
  domain?: string;
  setDomain: jest.Mock;
  retry: jest.Mock;
  loadMore: jest.Mock;
}

interface AllValues {
  posts: FeedPost[] | null;
  status: string;
  message?: string;
  total: number;
  loadingMore: boolean;
  domain?: string;
  setDomain: jest.Mock;
  retry: jest.Mock;
  loadMore: jest.Mock;
}

const ownState: OwnValues = {
  posts: null,
  status: 'loading',
  message: undefined,
  nextCursor: null,
  loadingMore: false,
  domain: undefined,
  setDomain: jest.fn(),
  retry: jest.fn(),
  loadMore: jest.fn(),
};

const allState: AllValues = {
  posts: null,
  status: 'loading',
  message: undefined,
  total: 0,
  loadingMore: false,
  domain: undefined,
  setDomain: jest.fn(),
  retry: jest.fn(),
  loadMore: jest.fn(),
};

jest.mock('@/lib/posts/useMyFeed', () => ({
  useMyFeed: () => ownState,
}));

jest.mock('@/lib/posts/usePublishedFeed', () => ({
  usePublishedFeed: () => allState,
}));

jest.mock('next/navigation', () => ({
  usePathname: () => '/org/feed',
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
}));

const ownPost: FeedPost = {
  id: 'p1',
  postType: 'hackathon',
  accountType: 'organization',
  title: 'Our hackathon',
  excerpt: 'A 24-hour build.',
  tags: ['ev'],
  publishedAt: '2026-10-30T10:00:00.000Z',
  author: { displayName: 'Acme Labs', avatarUrl: null, logoUrl: 'https://cdn.test/acme.png', verified: true },
  details: {},
  stats: { likes: 0, comments: 0, reshares: 0, liked: false, reshared: false },
};

const globalPost: FeedPost = {
  id: 'p2',
  postType: 'research_paper',
  accountType: 'individual',
  title: 'Someone else’s paper',
  excerpt: 'A study.',
  tags: ['ai'],
  publishedAt: '2026-10-29T10:00:00.000Z',
  author: { displayName: 'Asha Rao', avatarUrl: null, logoUrl: null, verified: false },
  details: {},
  stats: { likes: 0, comments: 0, reshares: 0, liked: false, reshared: false },
};

/** The account kind the session reports for the next render. */
let kind: OrgKind | undefined = 'organization';
let mounted: ReturnType<typeof render> | null = null;

const setState = (own: Partial<OwnValues> = {}, all: Partial<AllValues> = {}) => {
  mounted?.unmount();
  Object.assign(ownState, own); // the hook mocks read these each render
  Object.assign(allState, all);
  mounted = render(
    <OrgSessionContext.Provider value={{ status: 'ready', kind }}>
      <OrgFeedPage />
    </OrgSessionContext.Provider>,
  );
  return mounted;
};

describe('org feed page (Phase 2: account=mine + the global feed)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mounted?.unmount();
    mounted = null;
    kind = 'organization';
    Object.assign(ownState, {
      posts: null,
      status: 'loading',
      message: undefined,
      nextCursor: null,
      loadingMore: false,
      domain: undefined,
      setDomain: jest.fn(),
      retry: jest.fn(),
      loadMore: jest.fn(),
    });
    Object.assign(allState, {
      posts: null,
      status: 'loading',
      message: undefined,
      total: 0,
      loadingMore: false,
      domain: undefined,
      setDomain: jest.fn(),
      retry: jest.fn(),
      loadMore: jest.fn(),
    });
  });

  it('names the own tab for the account kind, and a neutral word while the session is unknown', () => {
    for (const [k, label] of [
      ['organization', 'Organisation posts'],
      ['institution', 'Institution posts'],
      [undefined, 'Our posts'],
    ] as const) {
      kind = k;
      setState();
      const tab = screen.getByRole('tab', { name: label });
      expect(tab).toHaveAttribute('aria-selected', 'true');
      expect(screen.getByRole('tab', { name: 'All posts' })).toHaveAttribute('aria-selected', 'false');
    }
  });

  it('offers a way to create a post from the header', () => {
    setState();
    // Posting opens in the shared composer; the account comes from the
    // session. (The sidebar offers the same destination to this test's page.)
    const creates = screen.getAllByRole('link', { name: 'Create post' });
    expect(creates.some((a) => a.getAttribute('href') === '/create')).toBe(true);
  });

  it('shows a skeleton, not an empty feed, while the own feed is loading', () => {
    setState();
    expect(screen.getByTestId('org-feed-loading')).toHaveAttribute('aria-busy', 'true');
    expect(screen.queryByTestId('org-feed-list')).toBeNull();
    expect(screen.queryByTestId('org-feed-empty')).toBeNull();
    // The tabs are known before either feed is.
    expect(screen.getByRole('tab', { name: 'Organisation posts' })).toBeInTheDocument();
  });

  it('lists the account’s own posts with a cursor load-more and no total line', () => {
    setState({ posts: [ownPost], status: 'ready', nextCursor: 'cursor-2' });

    expect(screen.getByTestId('org-feed-list')).toHaveTextContent('Our hackathon');
    // No count of everything: the own feed never has a total.
    expect(screen.queryByText(/Showing \d+ of \d+/)).toBeNull();
    expect(screen.getByText('1 post')).toBeInTheDocument();

    const more = screen.getByTestId('org-feed-load-more');
    expect(more).toHaveTextContent('Load more');
    fireEvent.click(more);
    expect(ownState.loadMore).toHaveBeenCalledTimes(1);
  });

  it('marks the end of the own feed when the cursor runs out, whatever the global total says', () => {
    setState({ posts: [ownPost], status: 'ready', nextCursor: null }, { total: 99 });

    expect(screen.queryByTestId('org-feed-load-more')).toBeNull();
    expect(screen.getByTestId('org-feed-end')).toHaveTextContent('You are all caught up');
  });

  it('switches to the global feed: total line, domain pills and a count load-more', () => {
    setState({ posts: [ownPost], status: 'ready', nextCursor: null }, { posts: [globalPost], status: 'ready', total: 5 });

    // The own tab has no pills — a domain filter is a global-feed concept.
    expect(screen.queryByTestId('domain-pills')).toBeNull();

    fireEvent.click(screen.getByRole('tab', { name: 'All posts' }));
    expect(screen.getByRole('tab', { name: 'All posts' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('org-feed-list')).toHaveTextContent('Someone else’s paper');
    expect(screen.getByText('Showing 1 of 5 posts')).toBeInTheDocument();

    const pills = screen.getByTestId('domain-pills');
    fireEvent.click(screen.getByRole('button', { name: 'Academic & Research' }));
    expect(allState.setDomain).toHaveBeenCalledWith('academic_research');

    const more = screen.getByTestId('org-feed-load-more');
    expect(more).toHaveTextContent('Load more (1 of 5)');
    fireEvent.click(more);
    expect(allState.loadMore).toHaveBeenCalledTimes(1);
    // The own feed's cursor endpoint was never asked for this page.
    expect(ownState.loadMore).not.toHaveBeenCalled();
    expect(pills).toBeInTheDocument();
  });

  it('marks the end of the global feed only when every post is showing', () => {
    setState({ posts: [ownPost], status: 'ready', nextCursor: null }, { posts: [globalPost, ownPost], status: 'ready', total: 2 });
    fireEvent.click(screen.getByRole('tab', { name: 'All posts' }));

    expect(screen.queryByTestId('org-feed-load-more')).toBeNull();
    expect(screen.getByTestId('org-feed-end')).toHaveTextContent('You are all caught up');
  });

  it('says what an empty own feed means, and what an empty global feed means', () => {
    setState({ posts: [], status: 'ready', nextCursor: null }, { posts: [], status: 'ready', total: 0 });
    expect(screen.getByTestId('org-feed-empty')).toHaveTextContent('Nothing published yet');

    fireEvent.click(screen.getByRole('tab', { name: 'All posts' }));
    expect(screen.getByTestId('org-feed-empty')).toHaveTextContent('Nothing published here yet');
  });

  it('offers the session back when the own feed finds it expired', () => {
    setState({ status: 'expired' });
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Your session has ended.');
    expect(screen.getByRole('link', { name: 'Sign in again' })).toHaveAttribute('href', '/org/login');
    expect(screen.queryByTestId('org-feed-list')).toBeNull();
  });

  it('retries the ask that failed on the own feed, naming the server’s reason', () => {
    setState({ status: 'unreachable', message: 'Could not reach the server' });
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Could not reach the server');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(ownState.retry).toHaveBeenCalledTimes(1);
  });

  it('never renders a page it cannot parse', () => {
    setState({ status: 'unknown' });
    expect(screen.getByRole('alert')).toHaveTextContent('does not understand');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(ownState.retry).toHaveBeenCalledTimes(1);
  });

  it('retries the global feed on the global tab, not the own one', () => {
    setState({ posts: [ownPost], status: 'ready', nextCursor: null }, { status: 'error', message: 'Server error' });
    fireEvent.click(screen.getByRole('tab', { name: 'All posts' }));

    expect(screen.getByRole('alert')).toHaveTextContent('Server error');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(allState.retry).toHaveBeenCalledTimes(1);
    expect(ownState.retry).not.toHaveBeenCalled();
  });
});
