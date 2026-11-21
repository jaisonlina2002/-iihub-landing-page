import { render, screen, within } from '@testing-library/react';
import OrgProfilePage from './page';
import { getOrgProfile, OrgProfileError, type OrgProfileView } from '@/features/organization/api/orgProfile';

jest.mock('next/navigation', () => ({
  usePathname: () => '/org/profile',
  useRouter: () => ({ push: jest.fn() }),
}));

jest.mock('@/features/organization/api/orgProfile', () => {
  const actual = jest.requireActual('@/features/organization/api/orgProfile');
  return { ...actual, getOrgProfile: jest.fn(), signOutOrg: jest.fn() };
});

const mocked = getOrgProfile as jest.Mock;

const company: OrgProfileView = {
  kind: 'organization',
  id: 'o1',
  slug: 'acme-labs',
  name: 'Acme Labs',
  type: 'startup',
  domain: 'acme.test',
  status: 'approved',
  verified: true,
  statusReason: null,
  logoUrl: null,
  coverUrl: null,
  profile: {
    about: 'We build sensors.', city: 'Chennai', website: 'https://acme.test', linkedinUrl: null,
    contactEmail: 'hello@acme.test', tagline: 'Sensing the soil', industry: 'AgriTech', sizeBand: '11-50',
    foundedYear: 2021, address: null, state: null, establishedYear: null, accreditation: null,
  },
  completeness: { percent: 80, missing: ['website'] },
};

const section = (name: string) =>
  screen.getByRole('heading', { level: 2, name }).closest('section') as HTMLElement;

/** The value next to a field label inside a section. */
const valueOf = (sectionName: string, label: string) =>
  within(section(sectionName)).getByText(label, { selector: 'dt' }).nextElementSibling as HTMLElement;

describe('Organisation profile (read-only)', () => {
  beforeEach(() => mocked.mockReset());

  it('shows a company’s saved fields in sections', async () => {
    mocked.mockResolvedValue(company);
    render(<OrgProfilePage />);

    expect(await screen.findByRole('heading', { level: 1, name: 'Acme Labs' })).toBeInTheDocument();
    expect(valueOf('About', 'Tagline')).toHaveTextContent('Sensing the soil');
    expect(valueOf('About', 'About')).toHaveTextContent('We build sensors.');
    expect(valueOf('Details', 'Industry')).toHaveTextContent('AgriTech');
    expect(valueOf('Details', 'Company size')).toHaveTextContent('11-50 people');
    expect(valueOf('Details', 'Founded')).toHaveTextContent('2021');
    expect(valueOf('Location', 'City')).toHaveTextContent('Chennai');
    expect(valueOf('Location', 'Address')).toHaveTextContent('Not added');
    expect(valueOf('Contact and links', 'Contact email')).toHaveTextContent('hello@acme.test');
    expect(valueOf('Contact and links', 'LinkedIn')).toHaveTextContent('Not added');
    // Institution-only fields are not shown for a company.
    expect(screen.queryByText('Accreditation')).toBeNull();
    expect(screen.queryByText('State')).toBeNull();
  });

  it('opens external links safely', async () => {
    mocked.mockResolvedValue(company);
    render(<OrgProfilePage />);

    const link = await screen.findByRole('link', { name: 'https://acme.test' });
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('never turns a non-http value into a link', async () => {
    mocked.mockResolvedValue({ ...company, profile: { ...company.profile, website: 'javascript:alert(1)' } });
    render(<OrgProfilePage />);

    await screen.findByRole('heading', { level: 1 });
    expect(valueOf('Contact and links', 'Website')).toHaveTextContent('Not added');
    expect(screen.queryByRole('link', { name: /javascript/ })).toBeNull();
  });

  it('shows an institution’s own fields instead of a company’s', async () => {
    mocked.mockResolvedValue({
      ...company,
      kind: 'institution',
      type: 'college',
      profile: { ...company.profile, tagline: null, industry: null, sizeBand: null, foundedYear: null,
        state: 'Tamil Nadu', establishedYear: 1978, accreditation: 'NAAC A' },
    });
    render(<OrgProfilePage />);

    expect(await screen.findByText('Institution profile')).toBeInTheDocument();
    expect(valueOf('Details', 'Accreditation')).toHaveTextContent('NAAC A');
    expect(valueOf('Details', 'Established')).toHaveTextContent('1978');
    expect(valueOf('Location', 'State')).toHaveTextContent('Tamil Nadu');
    expect(screen.queryByText('Industry')).toBeNull();
    expect(screen.queryByText('Tagline')).toBeNull();
  });

  it('edits through the existing wizard and links to the public page', async () => {
    mocked.mockResolvedValue(company);
    render(<OrgProfilePage />);

    expect(await screen.findByRole('link', { name: 'Edit profile' })).toHaveAttribute('href', '/org/profile-setup');
    expect(screen.getByRole('link', { name: 'View public page' })).toHaveAttribute('href', '/company/acme-labs');
  });

  it('shows completeness and what is still missing', async () => {
    mocked.mockResolvedValue(company);
    render(<OrgProfilePage />);

    expect(await screen.findByRole('heading', { level: 2, name: 'Profile completeness: 80%' })).toBeInTheDocument();
    expect(screen.getByText('Still to add: Website.')).toBeInTheDocument();
  });

  it('is part of the organisation workspace', async () => {
    mocked.mockResolvedValue(company);
    render(<OrgProfilePage />);

    await screen.findByRole('heading', { level: 1 });
    const nav = screen.getByRole('navigation', { name: 'Organisation dashboard' });
    expect(within(nav).getByRole('link', { name: 'Organisation profile' })).toHaveAttribute('aria-current', 'page');
  });

  it('tells a signed-out visitor to sign in', async () => {
    mocked.mockRejectedValue(new OrgProfileError('Please sign in to your organisation account.', 401));
    render(<OrgProfilePage />);

    expect(await screen.findByRole('alert')).toHaveTextContent(/sign in to your organisation account/i);
  });
});
