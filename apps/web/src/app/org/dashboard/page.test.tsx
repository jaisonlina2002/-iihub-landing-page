import { fireEvent, render, screen, within } from '@testing-library/react';
import OrgDashboardPage from './page';
import {
  getOrgDashboard,
  getOrgProfile,
  OrgProfileError,
  type OrgDashboard,
  type OrgProfileView,
} from '@/lib/api/orgProfile';

jest.mock('next/navigation', () => ({
  usePathname: () => '/org/dashboard',
  useRouter: () => ({ push: jest.fn() }),
}));

jest.mock('@/lib/api/orgProfile', () => {
  const actual = jest.requireActual('@/lib/api/orgProfile');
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
  credits: { balance: 0, recent: [] },
  recentPosts: [],
};

const figures: OrgDashboard = {
  ...emptyFigures,
  posts: { published: 2, drafts: 1 },
  engagement: { likes: 7, comments: 3, reshares: 1 },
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
    expect(screen.getByText('Admin · Head of HR')).toBeInTheDocument();
  });

  it('summary cards show real counts, and applications as not available', async () => {
    mocked.mockResolvedValue(view);
    mockedFigures.mockResolvedValue(figures);
    render(<OrgDashboardPage />);

    // The title appears in both the posts list and the activity; wait on the summary.
    await screen.findByRole('region', { name: 'Summary' });
    await within(screen.getByRole('region', { name: 'Summary' })).findByText('Members');
    expect(summary('Members')).toHaveTextContent('1');
    expect(summary('Published posts')).toHaveTextContent('2');
    expect(summary('Drafts')).toHaveTextContent('1');
    expect(summary('Applications')).toHaveTextContent('Not available');
    expect(summary('Verification')).toHaveTextContent('Waiting for approval');
    expect(summary('Credit balance')).toHaveTextContent('14');
  });

  it('lists posts, engagement, credits and recent activity from the API', async () => {
    mocked.mockResolvedValue(view);
    mockedFigures.mockResolvedValue(figures);
    render(<OrgDashboardPage />);

    await screen.findByRole('heading', { level: 2, name: 'Your posts' });
    const posts = section('Your posts');
    expect(within(posts).getByRole('link', { name: 'Embedded Systems Intern' })).toHaveAttribute('href', '/post/p1');
    expect(within(posts).getByText(/Internship Opening · Published/)).toBeInTheDocument();
    expect(within(posts).getByText('6 likes · 3 comments · 1 reshares')).toBeInTheDocument();
    // Drafts resume in the composer; published posts open their page.
    expect(within(posts).getByRole('link', { name: 'Untitled draft' })).toHaveAttribute('href', '/create?draft=p2');

    expect(section('Engagement')).toHaveTextContent('11');
    const credits = section('Credits');
    expect(within(credits).getByText('Post published')).toBeInTheDocument();
    expect(within(credits).getByText('−1')).toBeInTheDocument();
    expect(within(credits).getByText('+15')).toBeInTheDocument();

    const activity = section('Recent activity');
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

  it('an institution sees student and mentor counts as not available, never as numbers', async () => {
    mocked.mockResolvedValue({ ...view, kind: 'institution', type: 'college' });
    mockedFigures.mockResolvedValue({ ...emptyFigures, kind: 'institution' });
    render(<OrgDashboardPage />);

    expect(await screen.findByText('Institution dashboard')).toBeInTheDocument();
    await screen.findByText('Priya Raman');
    expect(summary('Students & mentors')).toHaveTextContent('Not available');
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
