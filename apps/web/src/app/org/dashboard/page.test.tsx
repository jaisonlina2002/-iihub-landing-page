import { render, screen } from '@testing-library/react';
import OrgDashboardPage from './page';
import { getOrgProfile, OrgProfileError, type OrgProfileView } from '@/lib/api/orgProfile';

jest.mock('next/navigation', () => ({
  usePathname: () => '/org/dashboard',
  useRouter: () => ({ push: jest.fn() }),
}));

jest.mock('@/lib/api/orgProfile', () => {
  const actual = jest.requireActual('@/lib/api/orgProfile');
  return { ...actual, getOrgProfile: jest.fn(), signOutOrg: jest.fn() };
});

const mocked = getOrgProfile as jest.Mock;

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

describe('Organisation dashboard', () => {
  beforeEach(() => mocked.mockReset());

  it('shows the real status, completeness and what is left to fill in', async () => {
    mocked.mockResolvedValue(view);
    render(<OrgDashboardPage />);

    expect(await screen.findByRole('heading', { level: 1, name: 'Acme Labs' })).toBeInTheDocument();
    expect(screen.getByText('Waiting for approval')).toBeInTheDocument();
    expect(screen.getByText('20%')).toBeInTheDocument();
    expect(screen.getByText('Add About')).toBeInTheDocument();
    expect(screen.getByText('Add City')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Edit profile' })).toHaveAttribute('href', '/org/profile-setup');
    expect(screen.getByRole('link', { name: 'View public page' })).toHaveAttribute('href', '/company/acme-labs');
  });

  it('marks features that are not built as Coming soon, with no invented numbers', async () => {
    mocked.mockResolvedValue(view);
    render(<OrgDashboardPage />);

    await screen.findByRole('heading', { level: 1 });
    expect(screen.getAllByText('Coming soon')).toHaveLength(4);
    expect(screen.getByText('Applicants')).toBeInTheDocument();
  });

  it('shows the reason when the organisation was not approved', async () => {
    mocked.mockResolvedValue({ ...view, status: 'rejected', statusReason: 'Domain does not match' });
    render(<OrgDashboardPage />);

    expect(await screen.findByText('Not approved')).toBeInTheDocument();
    expect(screen.getByText(/Reason: Domain does not match/)).toBeInTheDocument();
  });

  it('tells a signed-out visitor to sign in', async () => {
    mocked.mockRejectedValue(new OrgProfileError('Please sign in to your organisation account.', 401));
    render(<OrgDashboardPage />);

    expect(await screen.findByRole('alert')).toHaveTextContent(/sign in to your organisation account/i);
    expect(screen.getByRole('link', { name: 'Organisation sign in' })).toHaveAttribute('href', '/org/login');
  });
});
