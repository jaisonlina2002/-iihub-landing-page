import { render, screen, within } from '@testing-library/react';
import OrgVerificationPage from './page';
import { getOrgVerification, OrgProfileError, type OrgVerification } from '@/features/organization/api/orgProfile';

jest.mock('next/navigation', () => ({
  usePathname: () => '/org/verification',
  useRouter: () => ({ push: jest.fn() }),
}));

jest.mock('@/features/organization/api/orgProfile', () => {
  const actual = jest.requireActual('@/features/organization/api/orgProfile');
  return { ...actual, getOrgVerification: jest.fn(), signOutOrg: jest.fn() };
});

const mocked = getOrgVerification as jest.Mock;

const base: OrgVerification = {
  kind: 'organization',
  status: 'approved',
  verified: true,
  domain: 'acme.test',
  statusReason: null,
  method: 'work_email_domain',
  registeredAt: '2026-10-01T10:00:00.000Z',
  domainVerifiedAt: '2026-10-01T10:05:00.000Z',
  history: [
    { kind: 'domain_verified', at: '2026-10-01T10:05:00.000Z' },
    { kind: 'registered', at: '2026-10-01T10:00:00.000Z' },
  ],
};

const section = (name: string) =>
  screen.getByRole('heading', { level: 2, name }).closest('section') as HTMLElement;

describe('Organisation verification status', () => {
  beforeEach(() => mocked.mockReset());

  it('an approved organisation: verified domain, its date, and nothing to do', async () => {
    mocked.mockResolvedValue(base);
    render(<OrgVerificationPage />);

    expect(await screen.findByRole('heading', { level: 1, name: 'Approved' })).toBeInTheDocument();
    expect(screen.getByText(/Nothing to do\. Your organisation is verified/)).toBeInTheDocument();
    const how = section('How verification works');
    expect(within(how).getByText('acme.test')).toBeInTheDocument();
    expect(within(how).getByText(/^Yes, on /)).toBeInTheDocument();
    expect(within(how).getByText(/No documents are needed/)).toBeInTheDocument();
  });

  it('shows the full history with the team’s reasons', async () => {
    mocked.mockResolvedValue({
      ...base,
      status: 'suspended',
      statusReason: 'Logo misuse',
      history: [
        { kind: 'suspended', at: '2026-10-05T10:00:00.000Z', reason: 'Logo misuse' },
        { kind: 'reinstated', at: '2026-10-04T10:00:00.000Z' },
        { kind: 'rejected', at: '2026-10-02T10:00:00.000Z', reason: 'Domain does not match' },
        ...base.history,
      ],
    });
    render(<OrgVerificationPage />);

    expect(await screen.findByText('Reason from the I2HUB team: Logo misuse')).toBeInTheDocument();
    expect(screen.getByText(/Only the I2HUB team can reinstate/)).toBeInTheDocument();
    const items = within(section('History')).getAllByRole('listitem');
    expect(items.map((li) => li.querySelector('p')?.textContent)).toEqual([
      'Suspended by the I2HUB team',
      'Reinstated by the I2HUB team',
      'Not approved by the I2HUB team',
      'Work email domain verified',
      'Organisation registered on I2HUB',
    ]);
    expect(within(items[2]).getByText('Reason: Domain does not match')).toBeInTheDocument();
  });

  it('a domain not verified yet says so, and an empty history is plain', async () => {
    mocked.mockResolvedValue({
      ...base,
      status: 'pending_approval',
      verified: false,
      domainVerifiedAt: null,
      history: [],
    });
    render(<OrgVerificationPage />);

    expect(await screen.findByRole('heading', { level: 1, name: 'Waiting for approval' })).toBeInTheDocument();
    expect(within(section('How verification works')).getByText('Not yet')).toBeInTheDocument();
    expect(screen.getByText('No history recorded yet.')).toBeInTheDocument();
  });

  it('offers no way to change the status or submit anything', async () => {
    mocked.mockResolvedValue({ ...base, status: 'rejected', statusReason: 'Domain does not match' });
    render(<OrgVerificationPage />);

    await screen.findByRole('heading', { level: 1, name: 'Not approved' });
    // The page's own content: its header and sections (the workspace's
    // "Dashboard menu" toggle is navigation, not an action on the status).
    const header = screen.getByRole('heading', { level: 1 }).closest('header') as HTMLElement;
    for (const region of [header, section('How verification works'), section('History')]) {
      expect(within(region).queryByRole('button')).toBeNull();
      expect(within(region).queryByRole('textbox')).toBeNull();
    }
  });

  it('is part of the organisation workspace', async () => {
    mocked.mockResolvedValue(base);
    render(<OrgVerificationPage />);

    await screen.findByRole('heading', { level: 1 });
    const nav = screen.getByRole('navigation', { name: 'Organisation dashboard' });
    expect(within(nav).getByRole('link', { name: 'Verification status' })).toHaveAttribute('aria-current', 'page');
  });

  it('tells a signed-out visitor to sign in', async () => {
    mocked.mockRejectedValue(new OrgProfileError('Please sign in to your organisation account.', 401));
    render(<OrgVerificationPage />);

    expect(await screen.findByRole('alert')).toHaveTextContent(/sign in to your organisation account/i);
    expect(screen.getByRole('link', { name: 'Organisation sign in' })).toHaveAttribute('href', '/org/login');
  });
});
