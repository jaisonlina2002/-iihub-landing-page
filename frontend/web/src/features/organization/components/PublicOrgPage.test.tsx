import { fireEvent, render, screen } from '@testing-library/react';
import PublicOrgPage from './PublicOrgPage';

// The page has the shared Back button, which needs the app router.
jest.mock('next/navigation', () => ({
  useRouter: () => ({ back: jest.fn(), push: jest.fn(), replace: jest.fn() }),
  usePathname: () => '/company/acme-labs',
}));

// The page test has no App Router; the icon-only Message control is verified
// in MessageButton's own test.
jest.mock('@/features/messaging/components/MessageButton', () => ({
  __esModule: true,
  default: ({ name }: { name: string }) => <a href="/messages">Message {name}</a>,
}));

const page = (overrides: Record<string, unknown> = {}) => ({
  kind: 'organization',
  id: 'org-1',
  slug: 'acme-labs',
  name: 'Acme Labs',
  type: 'startup',
  domain: 'acme.test',
  verified: true,
  canManage: false,
  profile: {
    about: 'We build research tools.', city: 'Kochi', website: 'https://acme.example',
    linkedinUrl: null, contactEmail: 'hello@acme.example', tagline: 'Tools for builders',
    industry: 'Software', sizeBand: '11-50', foundedYear: 2019, address: null,
    state: null, establishedYear: null, accreditation: null,
  },
  ...overrides,
});

const reply = (status: number, body: unknown) =>
  Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body) } as Response);

describe('Public organisation page', () => {
  const fetchMock = jest.fn();
  beforeEach(() => {
    fetchMock.mockReset();
    global.fetch = fetchMock as unknown as typeof fetch;
  });

  it('shows the page-shaped skeleton (cover, logo, cards) while the page loads, not a blank screen', () => {
    fetchMock.mockReturnValueOnce(new Promise(() => undefined));
    render(<PublicOrgPage kind="organization" slug="acme-labs" />);

    const skeleton = screen.getByTestId('org-page-skeleton');
    expect(skeleton).toHaveAttribute('aria-busy', 'true');
    expect(skeleton).toHaveTextContent('Loading the page…');
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('loads the page for the slug and shows Home and About only', async () => {
    fetchMock.mockReturnValueOnce(reply(200, page()));
    render(<PublicOrgPage kind="organization" slug="acme-labs" />);

    expect(await screen.findByRole('heading', { name: 'Acme Labs' })).toBeInTheDocument();
    expect(fetchMock.mock.calls[0][0]).toMatch(/\/api\/pages\/organization\/acme-labs$/);
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ credentials: 'include' });

    expect(screen.getByText('We build research tools.')).toBeInTheDocument();
    expect(screen.getByText('Tools for builders')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Home' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'About' })).toBeInTheDocument();

    // The owner's parts are not here for a visitor.
    expect(screen.queryByRole('tab', { name: 'Dashboard' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Edit page' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Sign out' })).not.toBeInTheDocument();
    expect(screen.queryByText(/% complete/)).not.toBeInTheDocument();
    // The review status is for the owner only.
    expect(screen.queryByText('Approved')).not.toBeInTheDocument();
    // So are the admin view and the owner's post box.
    expect(screen.queryByText(/This is your page/)).not.toBeInTheDocument();
    expect(screen.queryByText('Organisation Console')).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Admin tools' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /start a post/i })).not.toBeInTheDocument();
  });

  it('shows the size and the founded year in the header facts', async () => {
    fetchMock.mockReturnValueOnce(reply(200, page()));
    render(<PublicOrgPage kind="organization" slug="acme-labs" />);
    await screen.findByRole('heading', { name: 'Acme Labs' });

    const facts = screen.getByRole('list', { name: 'Page facts' });
    expect(facts).toHaveTextContent('11-50 people');
    expect(facts).toHaveTextContent('Founded 2019');
  });

  it('shows the details on the About tab', async () => {
    fetchMock.mockReturnValueOnce(reply(200, page()));
    render(<PublicOrgPage kind="organization" slug="acme-labs" />);
    await screen.findByRole('heading', { name: 'Acme Labs' });

    fireEvent.click(screen.getByRole('tab', { name: 'About' }));
    // The size also sits in the header facts and the "At a glance" sidebar; the email in both the details and the sidebar.
    expect(screen.getAllByText('11-50 people')).toHaveLength(3);
    expect(screen.getAllByText('hello@acme.example')).toHaveLength(2);
  });

  it('asks the page owner to use their dashboard, without showing it here', async () => {
    fetchMock.mockReturnValueOnce(reply(200, page({ canManage: true })));
    render(<PublicOrgPage kind="organization" slug="acme-labs" />);

    expect(await screen.findByText('This is how everyone on IIHub sees your page.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open your dashboard' })).toHaveAttribute('href', '/org/landing');
    expect(screen.queryByRole('tab', { name: 'Dashboard' })).not.toBeInTheDocument();
  });

  it('lists the programmes on an institution’s About tab, grouped under departments', async () => {
    fetchMock.mockReturnValueOnce(
      reply(200, {
        ...page({
          kind: 'institution',
          slug: 'city-college',
          name: 'City College',
          type: 'college',
          profile: {
            about: 'A city college.', city: 'Kochi', website: null,
            linkedinUrl: null, contactEmail: null, tagline: null,
            industry: null, sizeBand: null, foundedYear: null, address: null,
            state: 'Kerala', establishedYear: 1960, accreditation: 'NAAC-A',
          },
          courses: [
            { name: 'B.Tech CSE', type: 'degree', duration: '4 years', department: 'Engineering' },
            { name: 'M.Tech CSE', type: 'degree', duration: '2 years', department: 'Engineering' },
            { name: 'B.Sc Physics', type: 'degree', duration: '3 years', department: 'Science' },
            { name: 'Entrepreneurship Certificate', type: 'certificate', duration: '6 months', department: null },
          ],
        }),
        kind: 'institution',
      }),
    );
    render(<PublicOrgPage kind="institution" slug="city-college" />);
    await screen.findByRole('heading', { name: 'City College' });

    fireEvent.click(screen.getByRole('tab', { name: 'About' }));

    expect(screen.getByRole('heading', { name: 'Programmes & courses' })).toBeInTheDocument();
    expect(screen.getByText('Engineering')).toBeInTheDocument();
    expect(screen.getByText('Science')).toBeInTheDocument();
    expect(screen.getByText('Institution-wide')).toBeInTheDocument();
    expect(screen.getByText('B.Tech CSE')).toBeInTheDocument();
    expect(screen.getAllByText(/Degree · 4 years|Degree · 2 years/).length).toBeGreaterThan(0);
    expect(screen.getByText('Certificate · 6 months')).toBeInTheDocument();
  });

  it('shows no programmes block for an institution with none, or for an organisation', async () => {
    fetchMock.mockReturnValueOnce(reply(200, page({ courses: [] })));
    render(<PublicOrgPage kind="organization" slug="acme-labs" />);
    await screen.findByRole('heading', { name: 'Acme Labs' });

    fireEvent.click(screen.getByRole('tab', { name: 'About' }));
    expect(screen.queryByRole('heading', { name: 'Programmes & courses' })).not.toBeInTheDocument();
  });

  it('shows the logo image in the header when the page has one, and the initials when not', async () => {
    fetchMock.mockReturnValueOnce(
      reply(200, page({
        kind: 'institution',
        slug: 'city-college',
        name: 'City College',
        logoUrl: '/api/pages/institution/city-college/logo',
      })),
    );
    const { unmount } = render(<PublicOrgPage kind="institution" slug="city-college" />);

    const logo = await screen.findByRole('img', { name: 'City College logo' });
    expect(logo).toHaveAttribute('src', '/api/pages/institution/city-college/logo');
    // The alt text plays the role-img part, so the tile's aria-label is not duplicated.
    expect(screen.queryByText('CC')).not.toBeInTheDocument();

    unmount();
    fetchMock.mockReturnValueOnce(reply(200, page({ kind: 'institution', slug: 'city-college', name: 'City College' })));
    render(<PublicOrgPage kind="institution" slug="city-college" />);
    await screen.findByRole('heading', { name: 'City College' });
    expect(screen.getByRole('img', { name: 'City College logo' })).toHaveTextContent('CC');
  });

  it('asks a signed-out visitor to log in', async () => {
    fetchMock.mockReturnValueOnce(reply(401, { message: 'Authentication required' }));
    render(<PublicOrgPage kind="institution" slug="city-college" />);

    expect(await screen.findByRole('heading', { name: 'Sign in to view this page' })).toBeInTheDocument();
    expect(fetchMock.mock.calls[0][0]).toMatch(/\/api\/pages\/institution\/city-college$/);
    expect(screen.getByRole('link', { name: 'Log in' })).toHaveAttribute('href', '/login');
    expect(screen.getByRole('link', { name: 'Create an account' })).toHaveAttribute('href', '/signup');
  });

  it('says so when the page does not exist or is not approved', async () => {
    fetchMock.mockReturnValueOnce(reply(404, { message: 'Page not found.' }));
    render(<PublicOrgPage kind="organization" slug="nope" />);

    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to home' })).toHaveAttribute('href', '/');
  });
});
