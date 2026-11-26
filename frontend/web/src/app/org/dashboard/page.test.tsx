import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import OrgDashboardPage from './page';
import {
  getOrgDashboard,
  getOrgProfile,
  OrgProfileError,
  type OrgDashboard,
  type OrgProfileView,
} from '@/features/organization/api/orgProfile';

jest.mock('next/navigation', () => ({
  usePathname: () => '/org/dashboard',
  useRouter: () => ({ push: jest.fn() }),
}));

// A fake socket: tests fire server events with `serverEmit`.
type Handler = (payload?: unknown) => void;
const socketHandlers = new Map<string, Handler[]>();
const serverEmit = (event: string, payload?: unknown) =>
  act(() => {
    for (const handler of socketHandlers.get(event) ?? []) handler(payload);
  });
jest.mock('socket.io-client', () => ({
  io: jest.fn(() => ({
    on: (event: string, handler: Handler) => {
      socketHandlers.set(event, [...(socketHandlers.get(event) ?? []), handler]);
    },
    disconnect: jest.fn(),
  })),
}));

// The institution's own sections load their own data; they have their own tests.
jest.mock('@/features/organization/components/dashboard/InstitutionSections', () => ({
  __esModule: true,
  default: () => <div data-testid="institution-sections" />,
}));

jest.mock('@/features/notification/api/notifications', () => ({
  fetchNotifications: jest.fn(async () => ({ items: [], nextCursor: null, limit: 20, unreadCount: 0 })),
}));

jest.mock('@/features/organization/api/orgProfile', () => {
  const actual = jest.requireActual('@/features/organization/api/orgProfile');
  return { ...actual, getOrgProfile: jest.fn(), getOrgDashboard: jest.fn(), signOutOrg: jest.fn() };
});

const mocked = getOrgProfile as jest.Mock;
const mockedFigures = getOrgDashboard as jest.Mock;

const view: OrgProfileView = {
  kind: 'organization',
  id: 'o1',
  slug: 'acme-labs',
  name: 'Acme Labs',
  type: 'startup',
  domain: 'acme.test',
  status: 'pending_approval',
  verified: true,
  statusReason: null,
  logoUrl: null,
  coverUrl: null,
  profile: {
    about: null, city: null, website: null, linkedinUrl: null, contactEmail: null,
    tagline: null, industry: null, sizeBand: null, foundedYear: null, address: null,
    state: null, establishedYear: null, accreditation: null,
  },
  completeness: { percent: 20, missing: ['about', 'city'] },
};

const emptyFigures: OrgDashboard = {
  kind: 'organization',
  accountId: 'o1',
  viewer: { name: 'Priya Raman', designation: 'Head of HR', role: 'admin' },
  members: { active: 1 },
  activity: [],
  posts: { published: 0, drafts: 0 },
  engagement: { likes: 0, comments: 0, reshares: 0 },
  followers: 0,
  applications: { total: 0, pending: 0 },
  trend: Array.from({ length: 30 }, (_, i) => ({
    day: `2026-10-${String(i + 1).padStart(2, '0')}`,
    likes: 0, comments: 0, reshares: 0, follows: 0, posts: 0, applications: 0,
  })),
  week: {
    current: { likes: 0, comments: 0, reshares: 0, follows: 0, posts: 0, applications: 0 },
    previous: { likes: 0, comments: 0, reshares: 0, follows: 0, posts: 0, applications: 0 },
  },
  topPosts: [],
  credits: { balance: 0, recent: [] },
  recentPosts: [],
};

function emptyFiguresTrendWith(index: number, values: Partial<OrgDashboard['trend'][number]>) {
  return emptyFigures.trend.map((d, i) => (i === index ? { ...d, ...values } : d));
}

const figures: OrgDashboard = {
  ...emptyFigures,
  posts: { published: 2, drafts: 1 },
  engagement: { likes: 7, comments: 3, reshares: 1 },
  followers: 12,
  applications: { total: 9, pending: 4 },
  trend: emptyFiguresTrendWith(27, { likes: 4, comments: 1, reshares: 1, follows: 2, posts: 1 }),
  week: {
    current: { likes: 6, comments: 3, reshares: 1, follows: 5, posts: 1, applications: 4 },
    previous: { likes: 1, comments: 0, reshares: 0, follows: 2, posts: 1, applications: 1 },
  },
  topPosts: [
    {
      id: 'p1', title: 'Embedded Systems Intern', postType: 'internship_opening',
      publishedAt: '2026-11-02T10:00:00.000Z', likes: 6, comments: 3, reshares: 1, score: 15,
    },
  ],
  credits: {
    balance: 14,
    recent: [
      { amount: -1, reason: 'publish', postId: 'p1', createdAt: '2026-11-02T10:00:00.000Z' },
      { amount: 15, reason: 'top_up', postId: null, createdAt: '2026-11-01T10:00:00.000Z' },
    ],
  },
  recentPosts: [
    {
      id: 'p1', title: 'Embedded Systems Intern', postType: 'internship_opening', status: 'published',
      updatedAt: '2026-11-02T10:00:00.000Z', publishedAt: '2026-11-02T10:00:00.000Z',
      likes: 6, comments: 3, reshares: 1,
    },
    {
      id: 'p2', title: null, postType: 'job_opening', status: 'draft',
      updatedAt: '2026-11-01T09:00:00.000Z', publishedAt: null,
      likes: 0, comments: 0, reshares: 0,
    },
  ],
  activity: [
    { kind: 'post_published', at: '2026-11-02T10:00:00.000Z', postId: 'p1', title: 'Embedded Systems Intern' },
    { kind: 'rejected', at: '2026-10-20T10:00:00.000Z', reason: 'Domain does not match' },
    { kind: 'domain_verified', at: '2026-10-01T10:05:00.000Z' },
    { kind: 'registered', at: '2026-10-01T10:00:00.000Z' },
  ],
};

/** The summary card with this label. */
const summary = (label: string) =>
  within(screen.getByRole('region', { name: 'Summary' }))
    .getByText(label, { selector: 'p' })
    .closest('div') as HTMLElement;

const section = (name: string) =>
  screen.getByRole('heading', { level: 2, name }).closest('section') as HTMLElement;

describe('Organisation dashboard overview', () => {
  beforeEach(() => {
    mocked.mockReset();
    mockedFigures.mockReset();
    mockedFigures.mockResolvedValue(emptyFigures);
    socketHandlers.clear();
  });

  it('shows the real status, completeness and what is left to fill in', async () => {
    mocked.mockResolvedValue(view);
    render(<OrgDashboardPage />);

    expect(await screen.findByRole('heading', { level: 1, name: 'Acme Labs' })).toBeInTheDocument();
    expect(screen.getAllByText('Waiting for approval').length).toBeGreaterThan(0);
    expect(screen.getByText('20%')).toBeInTheDocument();
    expect(screen.getByText('Add About')).toBeInTheDocument();
    expect(screen.getByText('Add City')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Edit profile' })).toHaveAttribute('href', '/org/profile-setup');
    expect(
      within(screen.getByRole('region', { name: 'Quick actions' })).getByRole('link', { name: 'Create post' }),
    ).toHaveAttribute('href', '/create');
    expect(screen.getByRole('link', { name: 'View public page' })).toHaveAttribute('href', '/company/acme-labs');
  });

  it('names the signed-in admin and their role in the header', async () => {
    mocked.mockResolvedValue(view);
    render(<OrgDashboardPage />);

    expect(await screen.findByText('Priya Raman')).toBeInTheDocument();
    expect(screen.getByText('Priya Raman').closest('p')).toHaveTextContent('Priya Raman · Admin · Head of HR');
  });

  it('KPI tiles show real totals and this week against the week before', async () => {
    mocked.mockResolvedValue(view);
    mockedFigures.mockResolvedValue(figures);
    render(<OrgDashboardPage />);

    await within(await screen.findByRole('region', { name: 'Summary' })).findByText('Followers');
    expect(summary('Followers')).toHaveTextContent('12');
    expect(summary('Followers')).toHaveTextContent('5 new this week · +3 vs previous 7 days');
    // 7 likes + 3 reviews + 1 reshare.
    expect(summary('Interactions')).toHaveTextContent('11');
    expect(summary('Interactions')).toHaveTextContent('10 new this week · +9 vs previous 7 days');
    expect(summary('Published posts')).toHaveTextContent('2');
    expect(summary('Published posts')).toHaveTextContent('No change vs previous 7 days');
    expect(summary('Published posts')).toHaveTextContent('1 draft waiting');
    expect(summary('Credit balance')).toHaveTextContent('14');
    expect(summary('Applications')).toHaveTextContent('9');
    expect(summary('Applications')).toHaveTextContent('4 new this week · +3 vs previous 7 days');
    expect(summary('Applications')).toHaveTextContent('4 waiting for your review');
  });

  it('charts the last 30 days and ranks the top posts', async () => {
    mocked.mockResolvedValue(view);
    mockedFigures.mockResolvedValue(figures);
    render(<OrgDashboardPage />);

    const chart = await screen.findByRole('img', { name: /6 interactions over the last 30 days/ });
    expect(section('Interactions, last 30 days')).toHaveTextContent('6 likes, reviews and reshares');

    // Arrow keys read a day: start at today and step back to the busy day.
    fireEvent.keyDown(chart, { key: 'ArrowRight' });
    fireEvent.keyDown(chart, { key: 'ArrowLeft' });
    fireEvent.keyDown(chart, { key: 'ArrowLeft' });
    const tip = within(section('Interactions, last 30 days')).getByRole('status');
    expect(tip).toHaveTextContent('Likes4');
    expect(tip).toHaveTextContent('New followers2');

    const top = section('Top posts');
    expect(within(top).getByRole('link', { name: 'Embedded Systems Intern' })).toHaveAttribute('href', '/post/p1');
    expect(within(top).getByText(/6 likes · 3 reviews · 1 reshares/)).toBeInTheDocument();
  });

  it('shows tile, chart and activity skeletons while the figures load', async () => {
    mocked.mockResolvedValue(view);
    mockedFigures.mockReturnValue(new Promise(() => undefined));
    render(<OrgDashboardPage />);

    const tiles = await screen.findByTestId('figures-skeleton');
    expect(tiles).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByTestId('trend-skeleton')).toHaveTextContent('Loading your trend and top posts…');
    expect(screen.queryByText('Loading…')).toBeNull();
  });

  it('re-reads the figures in place when the server says they changed', async () => {
    mocked.mockResolvedValue(view);
    mockedFigures.mockResolvedValueOnce(emptyFigures).mockResolvedValue(figures);
    render(<OrgDashboardPage />);

    await within(await screen.findByRole('region', { name: 'Summary' })).findByText('Followers');
    await waitFor(() => expect(socketHandlers.has('dashboard:changed')).toBe(true));
    serverEmit('connect');
    expect(screen.getByText('Live')).toHaveAttribute('role', 'status');

    serverEmit('dashboard:changed', { accountType: 'organization', accountId: 'o1' });
    await waitFor(() => expect(summary('Followers')).toHaveTextContent('12'));
    // The old figures stayed on screen while the new ones loaded: no skeleton.
    expect(screen.queryByText('Loading…')).toBeNull();
    expect(screen.queryByTestId('figures-skeleton')).toBeNull();
  });

  it('slides a new notification into Live activity without reloading', async () => {
    mocked.mockResolvedValue(view);
    render(<OrgDashboardPage />);

    expect(await screen.findByText(/appear here the moment they happen/)).toBeInTheDocument();
    await waitFor(() => expect(socketHandlers.has('notification:new')).toBe(true));
    serverEmit('notification:new', {
      count: 1,
      latest: {
        id: 'n1', type: 'POST_LIKED', title: 'Someone liked your post', body: 'Embedded Systems Intern',
        actorId: 'u2', entityType: 'post', entityId: 'p1', isRead: false, createdAt: new Date().toISOString(),
        actor: { id: 'u2', fullName: 'Asha Rao', username: 'asha', avatarUrl: null },
      },
    });

    const live = section('Live activity');
    expect(within(live).getByRole('link', { name: /Asha Rao · Someone liked your post/ })).toHaveAttribute('href', '/post/p1');
    expect(within(live).getByText('New')).toBeInTheDocument();
    expect(within(live).getByText('just now')).toBeInTheDocument();
  });

  it('says it is reconnecting when the socket drops', async () => {
    mocked.mockResolvedValue(view);
    render(<OrgDashboardPage />);

    await screen.findByRole('heading', { level: 1, name: 'Acme Labs' });
    await waitFor(() => expect(socketHandlers.has('disconnect')).toBe(true));
    serverEmit('disconnect');
    expect(screen.getByText(/Reconnecting · updating every 30s/)).toBeInTheDocument();
  });

  it('lists posts, engagement, credits and recent activity from the API', async () => {
    mocked.mockResolvedValue(view);
    mockedFigures.mockResolvedValue(figures);
    render(<OrgDashboardPage />);

    await screen.findByRole('heading', { level: 2, name: 'Your posts' });
    const posts = section('Your posts');
    expect(within(posts).getByRole('link', { name: 'Embedded Systems Intern' })).toHaveAttribute('href', '/post/p1');
    expect(within(posts).getByText(/Internship Opening · Published/)).toBeInTheDocument();
    expect(within(posts).getByText('6 likes · 3 reviews · 1 reshares')).toBeInTheDocument();
    // Drafts resume in the composer; published posts open their page.
    expect(within(posts).getByRole('link', { name: 'Untitled draft' })).toHaveAttribute('href', '/create?draft=p2');

    expect(section('Engagement')).toHaveTextContent('11');
    const credits = section('Credits');
    expect(within(credits).getByText('Post published')).toBeInTheDocument();
    expect(within(credits).getByText('−1')).toBeInTheDocument();
    expect(within(credits).getByText('+15')).toBeInTheDocument();

    const activity = section('Page history');
    expect(within(activity).getByRole('link', { name: 'Embedded Systems Intern' })).toHaveAttribute('href', '/post/p1');
    expect(within(activity).getByText('Not approved by the I2HUB team')).toBeInTheDocument();
    expect(within(activity).getByText('Reason: Domain does not match')).toBeInTheDocument();
    expect(within(activity).getByText('Work email domain verified')).toBeInTheDocument();
    expect(within(activity).getByText('Organisation registered on I2HUB')).toBeInTheDocument();
  });

  it('a new organisation sees zeros and plain empty states', async () => {
    mocked.mockResolvedValue(view);
    render(<OrgDashboardPage />);

    expect(await screen.findByText(/No posts yet/)).toBeInTheDocument();
    expect(screen.getByText('No credit activity yet.')).toBeInTheDocument();
    expect(screen.getByText('No activity yet.')).toBeInTheDocument();
    expect(screen.getByText(/No interactions in the last 30 days yet/)).toBeInTheDocument();
    expect(screen.getByText(/No interactions on your published posts yet/)).toBeInTheDocument();
    expect(summary('Published posts')).toHaveTextContent('0');
  });

  it('a figures failure keeps the rest of the dashboard and offers a retry', async () => {
    mocked.mockResolvedValue(view);
    mockedFigures.mockRejectedValueOnce(new OrgProfileError('Something went wrong. Please try again.', 500));
    render(<OrgDashboardPage />);

    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong');
    expect(screen.getByText('20%')).toBeInTheDocument();
    expect(screen.getByText('Add About')).toBeInTheDocument();

    mockedFigures.mockResolvedValueOnce(figures);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findAllByRole('link', { name: 'Embedded Systems Intern' })).not.toHaveLength(0);
    expect(mockedFigures).toHaveBeenCalledTimes(2);
  });

  it('shows the reason when the organisation was not approved', async () => {
    mocked.mockResolvedValue({ ...view, status: 'rejected', statusReason: 'Domain does not match' });
    render(<OrgDashboardPage />);

    expect((await screen.findAllByText('Not approved')).length).toBeGreaterThan(0);
    expect(screen.getByText(/Reason: Domain does not match/)).toBeInTheDocument();
  });

  it('an approved, complete organisation has nothing waiting', async () => {
    mocked.mockResolvedValue({ ...view, status: 'approved', completeness: { percent: 100, missing: [] } });
    render(<OrgDashboardPage />);

    expect(await screen.findByText('Nothing needs your attention. Nice work.')).toBeInTheDocument();
  });

  it('an institution sees its confirmed students instead of followers', async () => {
    mocked.mockResolvedValue({ ...view, kind: 'institution', type: 'college' });
    mockedFigures.mockResolvedValue({
      ...emptyFigures,
      kind: 'institution',
      followers: null,
      people: { current: 42, past: 118 },
      associations: { active: 36, pending: 4 },
      applications: { total: 4, pending: 3 },
    });
    render(<OrgDashboardPage />);

    expect(await screen.findByText('Institution dashboard')).toBeInTheDocument();
    await screen.findByText('Priya Raman');
    expect(within(screen.getByRole('region', { name: 'Summary' })).queryByText('Followers')).toBeNull();
    expect(summary('Students')).toHaveTextContent('36');
    expect(summary('Students')).toHaveTextContent('4 waiting for an answer · 160 linked from profiles');
    expect(summary('Verification')).toHaveTextContent('Waiting for approval');
  });

  it('gives an institution its own quick actions', async () => {
    mocked.mockResolvedValue({ ...view, kind: 'institution', type: 'college' });
    mockedFigures.mockResolvedValue({
      ...emptyFigures,
      kind: 'institution',
      followers: null,
      associations: { active: 2, pending: 5 },
      applications: { total: 4, pending: 3 },
    });
    render(<OrgDashboardPage />);

    const actions = (await screen.findByRole('heading', { name: 'Quick actions' })).closest('section') as HTMLElement;
    await waitFor(() =>
      expect(within(actions).getByRole('link', { name: 'Review applications (3)' })).toHaveAttribute('href', '/org/applications'),
    );
    expect(within(actions).getByRole('link', { name: 'Departments & courses' })).toHaveAttribute('href', '/org/departments');
    expect(within(actions).queryByRole('link', { name: 'Add a course' })).toBeNull();
    expect(within(actions).getByRole('link', { name: 'Students (5 waiting)' })).toHaveAttribute('href', '/org/students');
    // Courses offered, patents and projects.
    expect(screen.getByTestId('institution-sections')).toBeInTheDocument();
  });

  it('shows "Not available" for students when an older server sends no counts', async () => {
    mocked.mockResolvedValue({ ...view, kind: 'institution', type: 'college' });
    mockedFigures.mockResolvedValue({ ...emptyFigures, kind: 'institution', followers: null });
    render(<OrgDashboardPage />);

    await screen.findByText('Priya Raman');
    expect(summary('Students')).toHaveTextContent('Not available');
  });

  it('keeps an organisation free of the institution actions', async () => {
    mocked.mockResolvedValue(view);
    render(<OrgDashboardPage />);

    const actions = (await screen.findByRole('heading', { name: 'Quick actions' })).closest('section') as HTMLElement;
    expect(within(actions).queryByRole('link', { name: 'Departments & courses' })).toBeNull();
    expect(screen.queryByTestId('institution-sections')).toBeNull();
  });

  it('renders inside the organisation workspace with its sidebar', async () => {
    mocked.mockResolvedValue(view);
    render(<OrgDashboardPage />);

    await screen.findByRole('heading', { level: 1 });
    const nav = screen.getByRole('navigation', { name: 'Organisation dashboard' });
    expect(within(nav).getByRole('link', { name: 'Dashboard' })).toHaveAttribute('aria-current', 'page');
  });

  it('tells a signed-out visitor to sign in', async () => {
    mocked.mockRejectedValue(new OrgProfileError('Please sign in to your organisation account.', 401));
    render(<OrgDashboardPage />);

    expect(await screen.findByRole('alert')).toHaveTextContent(/sign in to your organisation account/i);
    expect(screen.getByRole('link', { name: 'Organisation sign in' })).toHaveAttribute('href', '/org/login');
  });
});
