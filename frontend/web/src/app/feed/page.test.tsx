import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { FeedPost } from '@/features/feed/api/feed';

import HomePage from './page';

jest.mock('@/features/profile/api/people', () => ({
  ...jest.requireActual('@/features/profile/api/people'),
  discoverPeople: jest.fn(async () => []),
}));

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
  refreshing: boolean;
  domain?: string;
  setDomain: jest.Mock;
  retry: jest.Mock;
  refresh: jest.Mock;
  loadMore: jest.Mock;
}

const feedState: FeedValues = {
  posts: null,
  status: 'loading',
  message: undefined,
  total: 0,
  loadingMore: false,
  refreshing: false,
  domain: undefined,
  setDomain: jest.fn(),
  retry: jest.fn(),
  refresh: jest.fn(async () => undefined),
  loadMore: jest.fn(),
};

// "Our posts" (organisation sessions) reads the account's own feed; a fixed answer is enough here.
jest.mock('@/features/feed/useMyFeed', () => ({
  useMyFeed: () => ({ posts: [], status: 'ready', nextCursor: null, loadingMore: false, retry: jest.fn(), loadMore: jest.fn() }),
}));

jest.mock('@/features/feed/usePublishedFeed', () => ({
  usePublishedFeed: () => feedState,
}));

jest.mock('@/features/post/useDrafts', () => ({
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

jest.mock('@/shared/session/useMe', () => {
  const actual = jest.requireActual<typeof import('@/shared/session/useMe')>('@/shared/session/useMe');
  const value = { me: null as unknown, error: null as string | null };
  return {
    ...actual,
    useMe: () => value,
    __setValue: (next: { me?: unknown; error?: string | null }) => Object.assign(value, next),
  };
});

const mockReplace = jest.fn();
jest.mock('next/navigation', () => ({
  usePathname: () => '/feed',
  useRouter: () => ({ push: jest.fn(), replace: mockReplace }),
}));

jest.mock('@/shared/api-client/client', () => ({
  ApiError: class extends Error {},
  apiClient: { get: jest.fn().mockResolvedValue({ data: { accountType: 'individual', balance: 0, entries: [], total: 0 } }) },
}));

import * as useMeModule from '@/shared/session/useMe';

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
  author: { displayName: 'Asha Rao', avatarUrl: null, username: 'asha.rao', logoUrl: null, verified: false },
  details: {},
    stats: { likes: 0, comments: 0, reshares: 0, liked: false, reshared: false },
};

const signedIn = { username: 'asha', avatarUrl: '', coverUrl: '', location: '', about: '', personas: [], education: [], experience: [], skills: [], languages: [], linkedin: '', portfolio: '' };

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
    // Signed in by default; the loading and signed-out cases set their own.
    (setMe as unknown as jest.Mock)({ me: signedIn, error: null });
  });

  it('shows nothing of the feed while it is not yet known whether the person is signed in', () => {
    (setMe as unknown as jest.Mock)({ me: null, error: null });
    setState({ posts: [feedPost], total: 1, status: 'ready' });
    expect(screen.getByRole('status')).toHaveAttribute('aria-busy', 'true');
    expect(screen.queryByRole('tab', { name: 'All posts' })).toBeNull();
    expect(screen.queryByText('Campus hackathon')).toBeNull();
  });

  it('goes straight to the sign-in page, with its banner, when a refresh finds the session over', () => {
    (setMe as unknown as jest.Mock)({ me: null, error: 'Session Expired - Please Login Again' });
    setState({ posts: [feedPost], total: 1, status: 'ready' });
    // M2-6-17: the page they were on goes with them, so signing in again brings them back to it.
    expect(mockReplace).toHaveBeenCalledWith('/login?error=session_expired&callbackUrl=%2Ffeed');
    // And the feed never shows in between.
    expect(screen.queryByText('Campus hackathon')).toBeNull();
    expect(screen.queryByRole('tab', { name: 'All posts' })).toBeNull();
  });

  it('renders each published post as a card with type, title, excerpt, tags, author and date', () => {
    setState({ posts: [feedPost], total: 1, status: 'ready' });
    expect(screen.getByText('Campus hackathon')).toBeInTheDocument();
    expect(screen.getByText('A 24-hour build.')).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Tags' })).toHaveTextContent('#ev#ct');
    expect(screen.getByText('Asha Rao')).toBeInTheDocument();
    // The drafts switcher is a real pill now (was sr-only), inactive by default.
    expect(screen.getByTestId('my-drafts-pill')).toHaveAttribute('aria-selected', 'false');
  });

  it('opens a post as a page, never as a popup over the feed', () => {
    setState({ posts: [feedPost], total: 1, status: 'ready' });
    // The post-opened-as-a-popup (PostModal) is deleted, not merely unrendered;
    // src/app/feed/post-popup.audit.test.ts fails the build if a merge brings
    // the component back, and this pins the card's own behaviour.
    expect(screen.queryByTestId('post-modal')).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('link', { name: 'Campus hackathon' })).toHaveAttribute('href', '/post/p1');
  });

  it('has the three columns: profile on the left, the feed, and the side panels on the right', () => {
    setState({ posts: [feedPost], total: 1, status: 'ready' });
    expect(screen.getByRole('complementary', { name: 'Your profile' })).toBeInTheDocument();
    expect(screen.getByRole('complementary', { name: 'Side panels' })).toBeInTheDocument();
    expect(screen.getByText('Strengthen Profile')).toBeInTheDocument();
    expect(screen.getByText('What You Can Post')).toBeInTheDocument();
  });

  it('shows the Institutes & Labs card with real pages, each linking to its own page, and no Drafts row in it', async () => {
    const get = (jest.requireMock('@/shared/api-client/client') as { apiClient: { get: jest.Mock } }).apiClient.get;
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
    // Drafts live in the "My drafts" tab, not in this card.
    expect(within(card).queryByRole('button', { name: /Drafts/ })).toBeNull();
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
    expect(within(loading).getAllByTestId('post-skeleton')).toHaveLength(3);
  });

  it('shows another placeholder card under the posts while more are loading', () => {
    setState({ posts: [feedPost], total: 5, status: 'ready', loadingMore: true });
    expect(screen.getAllByTestId('post-skeleton')).toHaveLength(1);
    setState({ posts: [feedPost], total: 5, status: 'ready', loadingMore: false });
    expect(screen.queryByTestId('post-skeleton')).toBeNull();
  });

  it('swaps the posts for skeletons while a pull to refresh reads the feed again, then shows them', () => {
    setState({ posts: [feedPost], total: 1, status: 'ready', refreshing: true });
    const region = screen.getByTestId('feed-loading');
    expect(region).toHaveAttribute('aria-busy', 'true');
    expect(within(region).getByText('Refreshing the feed…')).toHaveClass('sr-only');
    expect(screen.queryByTestId('feed-list')).toBeNull();

    setState({ refreshing: false });
    expect(screen.queryByTestId('feed-loading')).toBeNull();
    expect(screen.getByTestId('feed-list')).toBeInTheDocument();
  });

  it('shows the skeletons again on Try again, while the feed is read once more', () => {
    setState({ posts: null, status: 'error', message: 'Could not load the feed.' });
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    // The hook clears the posts and goes back to loading on a retry.
    setState({ posts: null, status: 'loading', message: undefined });
    expect(screen.getByTestId('feed-loading')).toHaveAttribute('aria-busy', 'true');
  });

  it('shows the whole page as placeholders, not a lone spinner, until we know who is signed in', () => {
    (setMe as unknown as jest.Mock)({ me: null, error: null });
    setState({});
    expect(screen.getByTestId('feed-page-skeleton')).toBeInTheDocument();
    expect(screen.getByText('Loading…')).toHaveClass('sr-only');
  });

  it("shows the person's own posts and connections on the profile card, and dashes when they cannot be read", async () => {
    const get = (jest.requireMock('@/shared/api-client/client') as { apiClient: { get: jest.Mock } }).apiClient.get;
    get.mockImplementation(async (url: string) =>
      String(url).startsWith('/api/me/post-stats')
        ? { data: { posts: 4, likes: 12, reshares: 3, connections: 7 } }
        : { data: { accountType: 'individual', balance: 0, entries: [], total: 0 } },
    );
    setState({ posts: [feedPost], total: 1, status: 'ready' });
    const numbers = await screen.findByRole('group', { name: 'Your numbers' }).catch(() => null);
    const list = numbers ?? (await screen.findByLabelText('Your numbers'));
    await waitFor(() => expect(list).toHaveTextContent('4Posts7Connections'));

    get.mockImplementation(async () => {
      throw new Error('down');
    });
    setState({ posts: [feedPost], total: 1, status: 'ready' });
    const dashes = await screen.findByLabelText('Your numbers');
    await waitFor(() => expect(dashes).toHaveTextContent('—Posts—Connections'));
  });

  it('shows the real number of posts on each domain pill, and no number when they cannot be read', async () => {
    const get = (jest.requireMock('@/shared/api-client/client') as { apiClient: { get: jest.Mock } }).apiClient.get;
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

  it('sorts only the posts on screen, with two real orders and no pretend filter', () => {
    const quiet = { ...feedPost, id: 'a', title: 'Quiet post', stats: { likes: 0, comments: 0, reshares: 0, liked: false, reshared: false } };
    const loved = { ...feedPost, id: 'b', title: 'Loved post', stats: { likes: 9, comments: 0, reshares: 0, liked: false, reshared: false } };
    setState({ posts: [quiet, loved], total: 2, status: 'ready' });

    const order = () => screen.getAllByTestId('feed-post').map((c) => (c.textContent?.includes('Loved post') ? 'loved' : 'quiet'));
    expect(order()).toEqual(['quiet', 'loved']);
    const group = screen.getByRole('radiogroup', { name: 'Sort by' });
    const choices = within(group).getAllByRole('radio');
    expect(choices.map((c) => c.textContent)).toEqual(['Newest', 'Most liked']);
    expect(within(group).getByRole('radio', { name: 'Newest' })).toBeChecked();

    fireEvent.click(within(group).getByRole('radio', { name: 'Most liked' }));
    expect(within(group).getByRole('radio', { name: 'Most liked' })).toBeChecked();
    expect(order()).toEqual(['loved', 'quiet']);

    // The old "verified talent only" checkbox filtered nothing real, so it is gone.
    expect(screen.queryByText(/Verified talent only/i)).toBeNull();
  });

  it('puts the profile card first, then the feed, then the side cards on a phone, and keeps one side column on a laptop and three on a wide screen', () => {
    setState({ posts: [feedPost], total: 1, status: 'ready' });
    const main = screen.getByTestId('feed-list').closest('.order-1');
    expect(main).not.toBeNull();
    expect(main).toHaveClass('lg:col-start-1', 'xl:col-start-2');
    expect(screen.getByRole('complementary', { name: 'Your profile' })).toHaveClass('order-first', 'xl:col-start-1');
    expect(screen.getByRole('complementary', { name: 'Side panels' })).toHaveClass('order-3', 'xl:col-start-3');
  });

  it('says what is true about credits, and offers no recharge that does not exist', () => {
    setState({ posts: [feedPost], total: 1, status: 'ready' });
    const panels = screen.getByRole('complementary', { name: 'Side panels' });
    expect(within(panels).getByText('Publishing spends one credit')).toBeInTheDocument();
    expect(within(panels).getByRole('link', { name: 'View wallet' })).toHaveAttribute('href', '/wallet');
    expect(within(panels).queryByText(/UPI|Recharge|Sovereign|Unlock Schematics/i)).toBeNull();
  });

  it('shows one clear message when the profile is complete', () => {
    (setMe as unknown as jest.Mock)({
      me: { username: 'asha', avatarUrl: 'x', location: 'Chennai', about: 'Hi', personas: ['student'], education: [{ institution: 'IIT Madras' }], experience: [{ organisation: 'Acme' }], skills: ['c'], languages: [{ name: 'English' }] },
      error: null,
    });
    setState({ posts: [feedPost], total: 1, status: 'ready' });
    const panels = screen.getByRole('complementary', { name: 'Side panels' });
    expect(within(panels).getAllByText(/complete/i).length).toBeGreaterThan(0);
    expect(within(panels).queryByText(/steps done/i)).toBeNull();
  });

  it('shows the place without the email saved inside the location', () => {
    (setMe as unknown as jest.Mock)({
      me: { username: 'asha', avatarUrl: '', location: 'Chennai, India | Email: aakashseralathan28@gmail.com', about: '', personas: [], education: [], experience: [], skills: [], languages: [] },
      error: null,
    });
    setState({ posts: [], total: 0, status: 'ready' });
    const card = screen.getByRole('region', { name: 'Your profile card' });
    expect(within(card).queryByText(/aakashseralathan28@gmail\.com|Email:/)).toBeNull();
    const line = within(card).getByText('Chennai, India');
    // A long place may wrap, but it never runs past the card's edge.
    expect(line.className).toMatch(/break-words/);
    expect(line.className).toMatch(/min-w-0/);
    expect(line.parentElement?.className).toMatch(/w-full/);
  });

  it('says where the person studies or works, worded for their primary persona', () => {
    (setMe as unknown as jest.Mock)({
      me: {
        username: 'asha', avatarUrl: '', location: 'Trichy', about: '', personas: ['student', 'employee'],
        education: [{ institution: 'Bishop Heber College', current: true }],
        experience: [{ organisation: 'Zoho', jobTitle: 'Intern', current: true }],
        skills: [], languages: [],
      },
      error: null,
    });
    setState({ posts: [], total: 0, status: 'ready' });
    const card = screen.getByRole('region', { name: 'Your profile card' });
    expect(within(card).getByTestId('persona-line')).toHaveTextContent('Studying at Bishop Heber College');
  });

  it('lists the most used tags as Ecosystem Trends, with "Trending" only where earned', () => {
    setState({
      posts: [
        { ...feedPost, id: 'a', tags: ['ev', 'ct'] },
        { ...feedPost, id: 'b', tags: ['ev', 'ct'] },
        { ...feedPost, id: 'c', tags: ['ev', 'solo'] },
      ],
      total: 3,
      status: 'ready',
    });
    const trends = screen.getByRole('region', { name: 'Ecosystem Trends' });
    expect(within(trends).getByText('#ev')).toBeInTheDocument();
    expect(within(trends).getByText('3 posts')).toBeInTheDocument();
    expect(within(trends).getByText('Trending')).toBeInTheDocument();   // 3 posts
    // A tag used by one post is listed, but never called trending.
    expect(within(trends).getByText('#solo')).toBeInTheDocument();
    expect(within(trends).getAllByText('Trending')).toHaveLength(1);

    // One post with a tag is not a trend at all.
    setState({ posts: [{ ...feedPost, id: 'a', tags: ['ev'] }], total: 1, status: 'ready' });
    expect(within(screen.getByRole('region', { name: 'Ecosystem Trends' })).queryByText('Trending')).toBeNull();

    setState({ posts: [{ ...feedPost, tags: [] }], total: 1, status: 'ready' });
    expect(screen.getByRole('region', { name: 'Ecosystem Trends' })).toHaveTextContent('No active topics yet');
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

    expect(screen.getByTestId('my-drafts-pill')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('my-drafts-pill'));
    await waitFor(() => expect(screen.getByTestId('my-drafts-pill')).toHaveAttribute('aria-selected', 'true'));
    // The published feed is out of the way; the drafts list is shown.
    expect(screen.queryAllByTestId('feed-post')).toHaveLength(0);
  });

  it('shows a signed-out panel with a log-in link instead of the feed', () => {
    (setMe as unknown as jest.Mock)({ me: null, error: 'Your session has ended. Please log in again.' });    setState({ posts: [feedPost], total: 1, status: 'ready' });
    expect(screen.getByText('Log in')).toHaveAttribute('href', '/login');
    expect(screen.queryByTestId('domain-pills')).toBeNull();
  });
  describe('for an organisation account', () => {
    const originalFetch = global.fetch;
    const orgView = {
      kind: 'organization',
      id: 'o1',
      slug: 'acme-labs',
      name: 'Acme Labs',
      type: 'startup',
      domain: 'acme.in',
      status: 'approved',
      verified: true,
      statusReason: null,
      logoUrl: null,
      coverUrl: null,
      profile: { about: null, city: 'Chennai', website: null, linkedinUrl: null, contactEmail: null, tagline: 'Robots for farms', industry: null, sizeBand: null, foundedYear: null, address: null, state: null, establishedYear: null, accreditation: null },
      completeness: { percent: 20, missing: ['about', 'website', 'industry', 'sizeBand'] },
    };

    beforeEach(() => {
      global.fetch = jest.fn((url: string) => {
        const json = (data: unknown) => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(data) } as Response);
        if (String(url).includes('/api/auth/me')) {
          return json({ fullName: 'Priya', email: 'priya@acme.in', phone: '', accountType: 'organization', emailVerified: true, phoneVerified: false, createdAt: '' });
        }
        if (String(url).includes('/api/org/profile')) return json(orgView);
        return Promise.reject(new Error('not mocked'));
      }) as unknown as typeof fetch;
    });
    afterEach(() => {
      global.fetch = originalFetch;
    });

    it("shows the organisation's own card and page strength, not a person's profile", async () => {
      setState({ posts: [feedPost], total: 1, status: 'ready' });

      expect(await screen.findByRole('region', { name: 'Your organisation' })).toBeInTheDocument();
      expect(await screen.findByText('Acme Labs')).toBeInTheDocument();
      expect(screen.getByText('Strengthen your page')).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Settings' })).toHaveAttribute('href', '/org/settings/account');
      expect(screen.getByRole('link', { name: 'View my page' })).toHaveAttribute('href', '/company/acme-labs');
      // A person's profile card and "Strengthen Profile" are not shown.
      expect(screen.queryByRole('region', { name: 'Your profile card' })).toBeNull();
      expect(screen.queryByText('Strengthen Profile')).toBeNull();
      // Each missing item points at the right step of the page setup.
      expect(screen.getAllByRole('link', { name: 'Add' })[0]).toHaveAttribute('href', '/org/profile-setup?step=1');
    })
    it('has one Dashboard entry in place of a sidebar, and an "Our posts" tab', async () => {
      setState({ posts: [feedPost], total: 1, status: 'ready' });

      const entry = await screen.findByTestId('org-dashboard-entry');
      expect(entry).toHaveAttribute('href', '/org/dashboard');
      expect(entry).toHaveTextContent('Dashboard');
      expect(screen.queryByRole('navigation', { name: 'Organisation dashboard' })).toBeNull();

      fireEvent.click(await screen.findByTestId('our-posts-pill'));
      expect(screen.getByTestId('our-posts-pill')).toHaveAttribute('aria-selected', 'true');
      expect(await screen.findByTestId('org-feed-empty')).toHaveTextContent('Nothing published yet');
    });
  });

  it('a person sees neither the Dashboard entry nor "Our posts"', async () => {
    setState({ posts: [feedPost], total: 1, status: 'ready' });
    await screen.findByTestId('my-drafts-pill');
    expect(screen.queryByTestId('our-posts-pill')).toBeNull();
    expect(screen.queryByTestId('org-dashboard-entry')).toBeNull();
  });

});
