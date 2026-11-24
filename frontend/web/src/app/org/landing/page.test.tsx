import { fireEvent, render, screen } from '@testing-library/react';
import OrgLandingPage from './page';

const push = jest.fn();
const replace = jest.fn();
let search = '';
jest.mock('next/navigation', () => ({
  useRouter: () => ({ push, replace }),
  useSearchParams: () => new URLSearchParams(search),
}));

const view = (overrides: Record<string, unknown> = {}) => ({
  kind: 'organization',
  id: 'org-1',
  name: 'Acme Labs',
  type: 'startup',
  domain: 'acme.test',
  status: 'approved',
  verified: true,
  statusReason: null,
  profile: {
    about: 'We build research tools.', city: 'Kochi', website: 'https://acme.example',
    linkedinUrl: null, contactEmail: 'hello@acme.example', tagline: 'Tools for builders',
    industry: 'Software', sizeBand: '11-50', foundedYear: 2019, address: null,
    state: null, establishedYear: null, accreditation: null,
  },
  completeness: { percent: 100, missing: [] },
  ...overrides,
});

const reply = (status: number, body: unknown) =>
  Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body) } as Response);

describe('Organisation landing page', () => {
  const fetchMock = jest.fn();
  beforeEach(() => {
    fetchMock.mockReset();
    push.mockReset();
    replace.mockReset();
    search = '';
    global.fetch = fetchMock as unknown as typeof fetch;
  });

  it('shows the company page header for a signed-in admin', async () => {
    fetchMock.mockReturnValueOnce(reply(200, view()));
    render(<OrgLandingPage />);

    expect(await screen.findByRole('heading', { name: 'Acme Labs' })).toBeInTheDocument();
    expect(screen.getByText('Tools for builders')).toBeInTheDocument();
    const facts = screen.getByRole('list', { name: 'Page facts' });
    expect(facts).toHaveTextContent('Startup');
    expect(facts).toHaveTextContent('Software');
    expect(facts).toHaveTextContent('Kochi');
    expect(screen.getByRole('img', { name: 'Acme Labs logo' })).toHaveTextContent('AL');
    expect(screen.getByText(/Domain verified: acme.test/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Visit website' })).toHaveAttribute('href', 'https://acme.example');
    expect(screen.getByRole('link', { name: 'Edit page' })).toHaveAttribute('href', '/org/profile-setup');
    expect(screen.getByText('We build research tools.')).toBeInTheDocument();
    expect(screen.queryByText(/% complete/)).not.toBeInTheDocument();
  });

  it('gives the admin an admin view: console label, post box, admin tools, read more', async () => {
    fetchMock.mockReturnValueOnce(reply(200, view()));
    render(<OrgLandingPage />);
    await screen.findByRole('heading', { name: 'Acme Labs' });

    expect(screen.getByText('This is your page. Only you see the admin tools.')).toBeInTheDocument();
    expect(screen.getByText('Organisation Console')).toBeInTheDocument();
    expect(screen.getByText('Admin')).toBeInTheDocument();

    // Posting opens in the shared composer, from this page's own box: real posts, not a browser copy.
    expect(screen.getByRole('link', { name: /start a post as acme labs/i })).toHaveAttribute('href', '/create');
    // Openings are real posts people apply to; posting one opens the same composer.
    expect(await screen.findByRole('link', { name: /post an opening/i })).toHaveAttribute('href', '/create');

    const tools = screen.getByRole('region', { name: 'Admin tools' });
    expect(tools).toHaveTextContent('Edit page details');
    expect(tools).toHaveTextContent('Invite your team');
    fireEvent.click(screen.getByRole('button', { name: 'Open the dashboard' }));
    expect(screen.getByRole('tab', { name: 'Dashboard' })).toHaveAttribute('aria-selected', 'true');

    fireEvent.click(screen.getByRole('tab', { name: 'Home' }));
    fireEvent.click(screen.getByRole('button', { name: /read more on about tab/i }));
    expect(screen.getByRole('tab', { name: 'About' })).toHaveAttribute('aria-selected', 'true');
  });

  it('switches between Home, About and Dashboard', async () => {
    fetchMock.mockReturnValueOnce(reply(200, view()));
    render(<OrgLandingPage />);
    await screen.findByRole('heading', { name: 'Acme Labs' });

    fireEvent.click(screen.getByRole('tab', { name: 'About' }));
    expect(screen.getByRole('tab', { name: 'About' })).toHaveAttribute('aria-selected', 'true');
    // The size also sits in the header facts and the "At a glance" sidebar; the email in both the details and the sidebar.
    expect(screen.getAllByText('11-50 people')).toHaveLength(3);
    expect(screen.getAllByText('hello@acme.example')).toHaveLength(2);

    fireEvent.click(screen.getByRole('tab', { name: 'Dashboard' }));
    // The owner's header shows the status chip and the Dashboard tile shows it too.
    expect(screen.getAllByText('Approved')).toHaveLength(2);
    // The page-strength ring in the sidebar and the Dashboard tile both show it.
    expect(screen.getAllByText('100%')).toHaveLength(2);
    // Said by the Dashboard checklist and by the sidebar's page-strength card.
    expect(screen.getAllByText('Everything is filled in. Nice work.')).toHaveLength(2);
  });

  it('nudges an incomplete page and lists what is missing on the dashboard', async () => {
    fetchMock.mockReturnValueOnce(
      reply(200, view({ completeness: { percent: 60, missing: ['website', 'sizeBand'] } })),
    );
    render(<OrgLandingPage />);

    expect(await screen.findByText(/Your page is 60% complete/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Complete your page' })).toHaveAttribute('href', '/org/profile-setup');

    fireEvent.click(screen.getByRole('tab', { name: 'Dashboard' }));
    expect(screen.getByText('Add your website')).toBeInTheDocument();
    expect(screen.getByText('Add your company size')).toBeInTheDocument();
  });

  it('shows the institute details for an institute', async () => {
    fetchMock.mockReturnValueOnce(
      reply(
        200,
        view({
          kind: 'institution',
          name: 'City College',
          type: 'college',
          profile: { ...view().profile, state: 'Tamil Nadu', accreditation: 'NAAC A', establishedYear: 1965, industry: null, sizeBand: null, tagline: null },
        }),
      ),
    );
    render(<OrgLandingPage />);
    await screen.findByRole('heading', { name: 'City College' });

    fireEvent.click(screen.getByRole('tab', { name: 'About' }));
    expect(screen.getByText('NAAC A', { selector: 'dd' })).toBeInTheDocument();
    expect(screen.getAllByText('1965')).toHaveLength(2);
    expect(screen.getAllByText('Kochi, Tamil Nadu').length).toBeGreaterThan(0);
    expect(screen.queryByText('Company size')).not.toBeInTheDocument();
  });

  it('signs out and goes to the organisation sign in', async () => {
    fetchMock.mockReturnValueOnce(reply(200, view())).mockReturnValueOnce(reply(204, null));
    render(<OrgLandingPage />);

    fireEvent.click(await screen.findByRole('button', { name: 'Sign out' }));
    await screen.findByRole('heading', { name: 'Acme Labs' });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(fetchMock.mock.calls[1][0]).toMatch(/\/api\/auth\/logout$/);
    expect(fetchMock.mock.calls[1][1]).toMatchObject({ method: 'POST', credentials: 'include' });
    // replace, not push: Back after signing out must not reopen the workspace.
    expect(replace).toHaveBeenCalledWith('/org/login');
  });

  it('asks someone with no session to sign in, and does not claim anything is verified', async () => {
    fetchMock.mockReturnValueOnce(reply(401, { message: 'Authentication required' }));
    render(<OrgLandingPage />);

    expect(await screen.findByRole('heading', { name: 'Sign in to your organisation' })).toBeInTheDocument();
    expect(screen.queryByText(/verified/i)).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Continue to organisation sign in' })).toHaveAttribute('href', '/org/login');
    expect(screen.getByRole('link', { name: 'Register your organisation' })).toHaveAttribute('href', '/org/signup');
  });

  it('has an account bar with a link to the visitor view and to the account page', async () => {
    fetchMock.mockReturnValueOnce(reply(200, view({ slug: 'acme-labs' })));
    render(<OrgLandingPage />);
    await screen.findByRole('heading', { name: 'Acme Labs' });

    const bar = screen.getByRole('navigation', { name: 'Account' });
    expect(bar).toHaveTextContent('My account');
    expect(screen.getByRole('link', { name: /View as visitor/ })).toHaveAttribute('href', '/company/acme-labs');
    expect(screen.getByRole('link', { name: 'My account' })).toHaveAttribute('href', '/account');
  });

  it('shows the page-strength card with what to do next', async () => {
    fetchMock.mockReturnValueOnce(
      reply(200, view({ completeness: { percent: 60, missing: ['website', 'sizeBand'] } })),
    );
    render(<OrgLandingPage />);

    const ring = await screen.findByRole('progressbar', { name: 'Page completeness' });
    expect(ring).toHaveAttribute('aria-valuenow', '60');
    expect(screen.getByRole('heading', { name: 'Page strength' })).toBeInTheDocument();
  });

  it('copies the page link from the Dashboard', async () => {
    const writeText = jest.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    fetchMock.mockReturnValueOnce(reply(200, view({ slug: 'acme-labs' })));
    render(<OrgLandingPage />);
    await screen.findByRole('heading', { name: 'Acme Labs' });

    fireEvent.click(screen.getByRole('tab', { name: 'Dashboard' }));
    fireEvent.click(screen.getByRole('button', { name: 'Copy link' }));

    expect(writeText).toHaveBeenCalledWith(expect.stringMatching(/\/company\/acme-labs$/));
    expect(await screen.findByRole('button', { name: 'Copied' })).toBeInTheDocument();
  });
});
