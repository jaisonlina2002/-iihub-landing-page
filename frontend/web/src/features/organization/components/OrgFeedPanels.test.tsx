import { act, render, screen, waitFor, within } from '@testing-library/react';

import { InviteTeamCard, OrgThisWeekCard } from './OrgFeedPanels';
import OrgOwnPosts, { PostInsightsRow } from './OrgOwnPosts';
import ConnectButton from '@/features/relationship/components/ConnectButton';
import { ViewerIsOrgContext } from '@/shared/session/viewerKind';
import { getOrgDashboard, getPostInsights, type OrgDashboard } from '@/features/organization/api/orgProfile';
import type { FeedPost } from '@/features/feed/api/feed';

type Handler = (payload?: unknown) => void;
const socketHandlers = new Map<string, Handler[]>();
const serverEmit = (event: string, payload?: unknown) =>
  act(() => {
    for (const handler of socketHandlers.get(event) ?? []) handler(payload);
  });
jest.mock('socket.io-client', () => ({
  io: jest.fn(() => ({
    on: (event: string, handler: Handler) => socketHandlers.set(event, [...(socketHandlers.get(event) ?? []), handler]),
    disconnect: jest.fn(),
  })),
}));

jest.mock('@/features/organization/api/orgProfile', () => ({
  ...jest.requireActual('@/features/organization/api/orgProfile'),
  getOrgDashboard: jest.fn(),
  getPostInsights: jest.fn(),
}));
const dashboardMock = getOrgDashboard as jest.Mock;
const insightsMock = getPostInsights as jest.Mock;

const post: FeedPost = {
  id: 'p1',
  postType: 'internship_opening',
  accountType: 'organization',
  title: 'Firmware intern',
  excerpt: 'Join us.',
  tags: [],
  publishedAt: '2026-11-10T10:00:00.000Z',
  author: { displayName: 'Acme Labs', avatarUrl: null, username: null, logoUrl: null, verified: true },
  details: {},
  stats: { likes: 0, comments: 0, reshares: 0, liked: false, reshared: false },
};
jest.mock('@/features/feed/useMyFeed', () => ({
  useMyFeed: () => ({ posts: [post], status: 'ready', nextCursor: null, loadingMore: false, retry: jest.fn(), loadMore: jest.fn() }),
}));

const week = (n: number) => ({ likes: n, comments: 1, reshares: 0, follows: n, posts: 0, applications: n });
const figures = (overrides: Partial<OrgDashboard> = {}) =>
  ({
    kind: 'organization',
    followers: 20,
    applications: { total: 6, pending: 2 },
    week: { current: week(5), previous: week(2) },
    ...overrides,
  }) as OrgDashboard;

beforeEach(() => {
  socketHandlers.clear();
  dashboardMock.mockReset();
  insightsMock.mockReset();
});

describe('This week card', () => {
  it('shows the week against the week before, and what is waiting', async () => {
    dashboardMock.mockResolvedValue(figures());
    render(<OrgThisWeekCard />);

    const card = (await screen.findByRole('heading', { name: 'This week' })).closest('section') as HTMLElement;
    expect(await within(card).findByText('New followers')).toBeInTheDocument();
    expect(within(card).getByText('New followers').closest('div')).toHaveTextContent('5+3 vs last week');
    expect(within(card).getByText('Interactions').closest('div')).toHaveTextContent('6+3 vs last week');
    expect(within(card).getByText('Applications').closest('div')).toHaveTextContent('5+3 vs last week');
    expect(within(card).getByRole('link', { name: /2 applications to review/ })).toHaveAttribute('href', '/org/applications');
    expect(within(card).getByRole('link', { name: 'Open dashboard' })).toHaveAttribute('href', '/org/dashboard');
  });

  it('refreshes live when the server says the figures moved', async () => {
    dashboardMock.mockResolvedValueOnce(figures()).mockResolvedValue(figures({ week: { current: week(9), previous: week(2) } }));
    render(<OrgThisWeekCard />);
    await screen.findByText('New followers');
    await waitFor(() => expect(socketHandlers.has('dashboard:changed')).toBe(true));

    serverEmit('dashboard:changed', { accountType: 'organization', accountId: 'o1' });
    await waitFor(() => expect(screen.getByText('New followers').closest('div')).toHaveTextContent('9+7 vs last week'));
  });

  it('leaves out followers for an institution (they cannot be followed)', async () => {
    dashboardMock.mockResolvedValue(figures({ kind: 'institution', followers: null }));
    render(<OrgThisWeekCard />);
    await screen.findByText('Interactions');
    expect(screen.queryByText('New followers')).toBeNull();
  });
});

describe('Invite your team card', () => {
  it('is a labelled preview linking to the invite screen', () => {
    render(<InviteTeamCard />);
    expect(screen.getByText('Preview')).toBeInTheDocument();
    expect(screen.getByText(/not emailed yet/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Invite people' })).toHaveAttribute('href', '/org/team/invite');
  });
});

describe('Insights under our own posts', () => {
  it('shows interactions and applicants, with a way to review them', () => {
    render(<PostInsightsRow postType="job_opening" insight={{ likes: 12, comments: 3, reshares: 2, applications: 5 }} />);
    const row = screen.getByTestId('post-insights');
    expect(row).toHaveTextContent('12 likes · 3 reviews · 2 reshares · 5 applicants');
    expect(within(row).getByRole('link', { name: 'Review applicants' })).toHaveAttribute('href', '/org/applications');
  });

  it('says nothing about applicants on a post that takes none', () => {
    render(<PostInsightsRow postType="hackathon" insight={{ likes: 1, comments: 0, reshares: 0, applications: 0 }} />);
    expect(screen.getByTestId('post-insights')).not.toHaveTextContent('applicant');
    expect(screen.queryByRole('link', { name: 'Review applicants' })).toBeNull();
  });

  it('asks the API for the loaded posts and shows the answer under each one', async () => {
    insightsMock.mockResolvedValue({ insights: { p1: { likes: 4, comments: 1, reshares: 0, applications: 2 } } });
    render(<OrgOwnPosts fresh={{}} />);

    expect(await screen.findByTestId('post-insights')).toHaveTextContent('4 likes · 1 reviews · 0 reshares · 2 applicants');
    expect(insightsMock).toHaveBeenCalledWith(['p1']);
  });
});

describe('Connect for organisation viewers', () => {
  it('is not offered to an organisation', () => {
    const { container } = render(
      <ViewerIsOrgContext.Provider value={true}>
        <ConnectButton userId="u1" name="Asha" />
      </ViewerIsOrgContext.Provider>,
    );
    expect(container).toBeEmptyDOMElement();
  });
});
