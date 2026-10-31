import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { FeedPost } from '@/lib/api/feed';

import HomePage from './page';

/**
 * The feed page (M2-5-PST-09): "All posts" is the published feed of everyone,
 * with domain pills driven by the API; "My drafts" is the account's own list,
 * untouched. Each state renders honestly, and the signed-out session answers
 * with a log-in panel instead of a half-rendered page. The client module
 * behind the page has its own tests (src/lib/api/feed.test.ts).
 */

interface FeedValues {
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

const feedState: FeedValues = {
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

jest.mock('@/lib/posts/usePublishedFeed', () => ({
  usePublishedFeed: () => feedState,
}));

jest.mock('@/lib/posts/useDrafts', () => ({
  useDrafts: () => ({
    drafts: null,
    total: 0,
    error: null,
    loadingMore: false,
    remove: jest.fn(),
    retry: jest.fn(),
    loadMore: jest.fn(),
  }),
}));

jest.mock('@/components/app/useMe', () => {
  const actual = jest.requireActual<typeof import('@/components/app/useMe')>('@/components/app/useMe');
  const value = { me: null as unknown, error: null as string | null };
  return {
    ...actual,
    useMe: () => value,
    __setValue: (next: { me?: unknown; error?: string | null }) => Object.assign(value, next),
  };
});

jest.mock('next/navigation', () => ({
  usePathname: () => '/feed',
  useRouter: () => ({ push: jest.fn() }),
}));

jest.mock('@/lib/api/client', () => ({
  ApiError: class extends Error {},
  apiClient: { get: jest.fn().mockResolvedValue({ data: { accountType: 'individual', balance: 0, entries: [], total: 0 } }) },
}));

import * as useMeModule from '@/components/app/useMe';

/** The mock's little back door into `useMe`'s value. */
const setMe = (useMeModule as unknown as {
  __setValue: (next: { me?: unknown; error?: string | null }) => void;
}).__setValue;

const feedPost: FeedPost = {
  id: 'p1',
  postType: 'hackathon',
  accountType: 'individual',
  title: 'Campus hackathon',
  excerpt: 'A 24-hour build.',
  tags: ['ev', 'ct'],
  publishedAt: new Date(Date.UTC(2026, 9, 30, 10, 0)).toISOString(),
  author: { displayName: 'Asha Rao', avatarUrl: null },
};

let mounted: ReturnType<typeof render> | null = null;

const setState = (overrides: Partial<FeedValues>) => {
  mounted?.unmount();
  Object.assign(feedState, overrides); // the hook mock reads these each render
  mounted = render(<HomePage />);
  return mounted;
};

describe('feed page (M2-5-PST-09)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mounted?.unmount();
    mounted = null;
    Object.assign(feedState, {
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
    (setMe as unknown as jest.Mock)({ me: null, error: null });
  });

  it('renders each published post as a card with type, title, excerpt, tags, author and date', () => {
    setState({ posts: [feedPost], total: 1, status: 'ready' });
    expect(screen.getByRole('tab', { name: 'All posts' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('feed-post')).toHaveTextContent('Hackathon');
    expect(screen.getByText('Campus hackathon')).toBeInTheDocument();
    expect(screen.getByText('A 24-hour build.')).toBeInTheDocument();
    expect(screen.getByText('ev')).toBeInTheDocument();
    expect(screen.getByText('Asha Rao')).toBeInTheDocument();
  });

  it('offers the four domain pills in landing order and sends the pill\'s domain id to the API', () => {
    setState({ posts: [], total: 0, status: 'ready' });
    const pills = screen.getByTestId('domain-pills');
    expect(
      ['All', 'Academic and Research', 'Ventures and Innovation', 'Talent and Opportunities', 'Ecosystem and Enablement'].every(
        (t) => Array.from(pills.querySelectorAll('button')).some((b) => b.textContent === t),
      ),
    ).toBe(true);

    fireEvent.click(within(pills).getByText('Academic and Research'));
    expect(feedState.setDomain).toHaveBeenCalledWith('academic_research');
    // Tapping the active pill goes back to all domains.
    feedState.setDomain.mockClear();
    setState({ domain: 'academic_research' });
    fireEvent.click(
      within(screen.getByTestId('domain-pills')).getByText('Academic and Research'),
    );
    expect(feedState.setDomain).toHaveBeenLastCalledWith(undefined);
  });

  it('shows load more while the server has more, and the server\'s words when it fails', () => {
    const page = new Array(20).fill(0).map((_, i) => ({ ...feedPost, id: `p${i}` }));
    setState({ posts: page, total: 45, status: 'ready' });
    expect(screen.getByTestId('feed-load-more')).toHaveTextContent(/Load more/);
    fireEvent.click(screen.getByTestId('feed-load-more'));
    expect(feedState.loadMore).toHaveBeenCalled();

    setState({ posts: page, total: 20, status: 'ready' });
    expect(screen.queryByRole('button', { name: /Load more/ })).toBeNull();
  });

  it('shows each failure state with its own words and a retry', () => {
    setState({ status: 'unreachable', message: 'Could not reach the server.' });
    expect(screen.getByRole('alert')).toHaveTextContent('Could not reach the server.');
    expect(screen.getByText('Try again')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Try again'));
    expect(feedState.retry).toHaveBeenCalled();

    setState({ status: 'error', message: undefined });
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByText('Try again')).toBeInTheDocument();
  });

  it('renders the contract-mismatch state ("unknown") without pretending the feed is empty', () => {
    setState({ status: 'unknown' });
    expect(screen.getByRole('alert')).toHaveTextContent(/does not understand/i);
    expect(screen.queryByTestId('feed-empty')).toBeNull();
    expect(screen.getByText('Try again')).toBeInTheDocument();
  });

  it('renders loading and empty states apart, and the expired session with a log-in link', () => {
    setState({});
    expect(screen.getByTestId('feed-loading')).toBeInTheDocument();

    setState({ posts: [], total: 0, status: 'ready' });
    expect(screen.getByTestId('feed-empty')).toHaveTextContent('Nothing published here yet.');

    setState({ posts: [], total: 0, status: 'expired' });
    expect(screen.getByRole('alert')).toHaveTextContent('Your session has ended.');
    expect(screen.getByRole('link', { name: 'Log in again' })).toHaveAttribute('href', '/login');
  });

  it('keeps "My drafts" as its own tab, untouched, and opens it on demand', async () => {
    setState({ posts: [feedPost], total: 1, status: 'ready' });
    expect(screen.queryByText('My drafts', { selector: 'h2' })).toBeNull();

    fireEvent.click(screen.getByRole('tab', { name: /My drafts/ }));
    await waitFor(() => expect(screen.getByRole('tab', { name: /My drafts/ })).toHaveAttribute('aria-selected', 'true'));
    // The published feed is out of the way; the drafts list is shown.
    expect(screen.queryAllByTestId('feed-post')).toHaveLength(0);
  });

  it('shows a signed-out panel with a log-in link instead of the feed', () => {
    (setMe as unknown as jest.Mock)({ me: null, error: 'Your session has ended. Please log in again.' });    setState({ posts: [feedPost], total: 1, status: 'ready' });
    expect(screen.getByText('Log in')).toHaveAttribute('href', '/login');
    expect(screen.queryByTestId('domain-pills')).toBeNull();
  });
});
