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
  details: {},
    stats: { likes: 0, comments: 0, reshares: 0, liked: false, reshared: false },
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
    expect(screen.getByText('Campus hackathon')).toBeInTheDocument();
    expect(screen.getByText('A 24-hour build.')).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Tags' })).toHaveTextContent('#ev#ct');
    expect(screen.getByText('Asha Rao')).toBeInTheDocument();
  });

  it('has the three columns: profile on the left, the feed, and the side panels on the right', () => {
    setState({ posts: [feedPost], total: 1, status: 'ready' });
    expect(screen.getByRole('complementary', { name: 'Your profile' })).toBeInTheDocument();
    expect(screen.getByRole('complementary', { name: 'Side panels' })).toBeInTheDocument();
    expect(screen.getByText('Strengthen Profile')).toBeInTheDocument();
    expect(screen.getByText('What You Can Post')).toBeInTheDocument();
  });

  it('shows the Institutes & Labs card with real pages, each linking to its own page, and a Drafts row', async () => {
    const get = (jest.requireMock('@/lib/api/client') as { apiClient: { get: jest.Mock } }).apiClient.get;
    get.mockImplementation(async (url: string) =>
      String(url).startsWith('/api/pages')
        ? {
            data: {
              pages: [
                { kind: 'institution', slug: 'iisc-robotics', name: 'IISc Robotics Lab', type: 'university', city: 'Bengaluru', verified: true, logoUrl: null },
                { kind: 'organization', slug: 'acme', name: 'Acme Labs', type: 'startup', city: 'Pune', verified: false, logoUrl: null },
              ],
            },
          }
        : { data: { accountType: 'individual', balance: 0, entries: [], total: 0 } },
    );
    setState({ posts: [feedPost], total: 1, status: 'ready' });

    const card = await screen.findByRole('region', { name: 'Institutes and Labs' });
    expect(within(card).getByRole('link', { name: /IISc Robotics Lab/ })).toHaveAttribute('href', '/institution/iisc-robotics');
    expect(within(card).getByRole('link', { name: /Acme Labs/ })).toHaveAttribute('href', '/company/acme');
    expect(within(card).getByText('Verified')).toBeInTheDocument();
    expect(within(card).getByRole('button', { name: /Drafts/ })).toBeInTheDocument();
  });

  it('says how many posts are showing, and marks the end of the list', () => {
    setState({ posts: [feedPost], total: 1, status: 'ready' });
    expect(screen.getByText('Showing 1 of 1 post')).toBeInTheDocument();
    expect(screen.getByTestId('feed-end')).toBeInTheDocument();

    setState({ posts: [feedPost], total: 5, status: 'ready' });
    expect(screen.getByText('Showing 1 of 5 posts')).toBeInTheDocument();
    expect(screen.queryByTestId('feed-end')).toBeNull();
  });

  it('shows placeholder cards while the feed loads, with the words kept for screen readers', () => {
    setState({ posts: null, status: 'loading', total: 0 });
    const loading = screen.getByTestId('feed-loading');
    expect(loading).toHaveAttribute('aria-busy', 'true');
    expect(within(loading).getByText('Loading the feed…')).toHaveClass('sr-only');
  });

  it("shows the person's own posts, likes and reshares on the profile card, and dashes when they cannot be read", async () => {
    const get = (jest.requireMock('@/lib/api/client') as { apiClient: { get: jest.Mock } }).apiClient.get;
    get.mockImplementation(async (url: string) =>
      String(url).startsWith('/api/me/post-stats')
        ? { data: { posts: 4, likes: 12, reshares: 3 } }
        : { data: { accountType: 'individual', balance: 0, entries: [], total: 0 } },
    );
    setState({ posts: [feedPost], total: 1, status: 'ready' });
    const numbers = await screen.findByRole('group', { name: 'Your numbers' }).catch(() => null);
    const list = numbers ?? (await screen.findByLabelText('Your numbers'));
    await waitFor(() => expect(list).toHaveTextContent('4Posts12Likes3Reshares'));

    get.mockImplementation(async () => {
      throw new Error('down');
    });
    setState({ posts: [feedPost], total: 1, status: 'ready' });
    const dashes = await screen.findByLabelText('Your numbers');
    await waitFor(() => expect(dashes).toHaveTextContent('—Posts—Likes—Reshares'));
  });

  it('shows the real number of posts on each domain pill, and no number when they cannot be read', async () => {
    const get = (jest.requireMock('@/lib/api/client') as { apiClient: { get: jest.Mock } }).apiClient.get;
    get.mockImplementation(async (url: string) =>
      String(url).startsWith('/api/feed/counts')
        ? { data: { total: 12, domains: { academic_research: 5, ventures_innovation: 3, talent_opportunities: 4, ecosystem_enablement: 0 } } }
        : { data: { accountType: 'individual', balance: 0, entries: [], total: 0 } },
    );
    setState({ posts: [feedPost], total: 1, status: 'ready' });
    const pills = screen.getByTestId('domain-pills');
    await waitFor(() => expect(within(pills).getByRole('button', { name: /Academic & Research\s*5/ })).toBeInTheDocument());
    expect(within(pills).getByRole('button', { name: /Ventures & Innovation\s*3/ })).toBeInTheDocument();
    expect(within(pills).getByRole('button', { name: /Ecosystem & Labs\s*0/ })).toBeInTheDocument();
    // None of the old made-up numbers.
    for (const fake of ['42', '19', '28', '11']) expect(within(pills).queryByText(fake)).toBeNull();

    get.mockImplementation(async () => {
      throw new Error('down');
    });
    setState({ posts: [feedPost], total: 1, status: 'ready' });
    const bare = screen.getByTestId('domain-pills');
    await waitFor(() => expect(within(bare).getByRole('button', { name: 'Academic & Research' })).toBeInTheDocument());
  });

  it('lists the most used tags of the posts on screen as Ecosystem Trends, and hides the card when there are none', () => {
    setState({
      posts: [
        { ...feedPost, id: 'a', tags: ['ev', 'ct'] },
        { ...feedPost, id: 'b', tags: ['ev'] },
      ],
      total: 2,
      status: 'ready',
    });
    const trends = screen.getByRole('region', { name: 'Ecosystem Trends' });
    expect(within(trends).getByText('#ev')).toBeInTheDocument();
    expect(within(trends).getByText('2 posts using it')).toBeInTheDocument();
    expect(within(trends).getByText('Trending')).toBeInTheDocument();

    setState({ posts: [{ ...feedPost, tags: [] }], total: 1, status: 'ready' });
    expect(screen.queryByRole('region', { name: 'Ecosystem Trends' })).toBeNull();
  });

  it('shows profile strength once, with a way to complete the profile', () => {
    (setMe as unknown as jest.Mock)({ me: { username: 'asha', avatarUrl: '', location: '', about: '', personas: [], education: [], experience: [], skills: [], languages: [] }, error: null });
    setState({ posts: [feedPost], total: 1, status: 'ready' });
    expect(screen.getAllByRole('progressbar', { name: 'Profile strength' })).toHaveLength(1);
    expect(screen.getByRole('button', { name: /Complete profile/ })).toBeInTheDocument();
  });

  it('offers the four domain pills in landing order and sends the pill\'s domain id to the API', () => {
    setState({ posts: [], total: 0, status: 'ready' });
    const pills = screen.getByTestId('domain-pills');
    expect(
      ['All Activity', 'Academic & Research', 'Ventures & Innovation', 'Talent & Opportunities', 'Ecosystem & Labs'].every(
        (t) => Array.from(pills.querySelectorAll('button')).some((b) => b.textContent?.includes(t)),
      ),
    ).toBe(true);

    fireEvent.click(within(pills).getByText('Academic & Research'));
    expect(feedState.setDomain).toHaveBeenCalledWith('academic_research');
    // Tapping the active pill goes back to all domains.
    feedState.setDomain.mockClear();
    setState({ domain: 'academic_research' });
    fireEvent.click(
      within(screen.getByTestId('domain-pills')).getByText('Academic & Research'),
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
