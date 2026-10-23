import { fireEvent, render, screen } from '@testing-library/react';
import OrgLandingPage from './page';

const push = jest.fn();
let search = '';
jest.mock('next/navigation', () => ({
  useRouter: () => ({ push }),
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
    search = '';
    global.fetch = fetchMock as unknown as typeof fetch;
  });

  it('shows the company page header for a signed-in admin', async () => {
    fetchMock.mockReturnValueOnce(reply(200, view()));
    render(<OrgLandingPage />);

    expect(await screen.findByRole('heading', { name: 'Acme Labs' })).toBeInTheDocument();
    expect(screen.getByText('Tools for builders')).toBeInTheDocument();
    expect(screen.getByText('Startup · Software · Kochi')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Acme Labs logo' })).toHaveTextContent('AL');
    expect(screen.getByText(/Domain verified: acme.test/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Visit website' })).toHaveAttribute('href', 'https://acme.example');
    expect(screen.getByRole('link', { name: 'Edit page' })).toHaveAttribute('href', '/org/profile-setup');
    expect(screen.getByText('We build research tools.')).toBeInTheDocument();
    expect(screen.queryByText(/% complete/)).not.toBeInTheDocument();
  });

  it('switches between Home, About and Dashboard', async () => {
    fetchMock.mockReturnValueOnce(reply(200, view()));
    render(<OrgLandingPage />);
    await screen.findByRole('heading', { name: 'Acme Labs' });

    fireEvent.click(screen.getByRole('tab', { name: 'About' }));
    expect(screen.getByRole('tab', { name: 'About' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('11-50 people')).toBeInTheDocument();
    expect(screen.getByText('hello@acme.example')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'Dashboard' }));
    expect(screen.getByText('Approved')).toBeInTheDocument();
    expect(screen.getByText('100%')).toBeInTheDocument();
    expect(screen.getByText('Everything is filled in. Nice work.')).toBeInTheDocument();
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
    expect(screen.getByText('1965')).toBeInTheDocument();
    expect(screen.getByText('Kochi, Tamil Nadu')).toBeInTheDocument();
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
    expect(push).toHaveBeenCalledWith('/org/login');
  });

  it('keeps the sign-up success message for someone with no session', async () => {
    search = 'name=Priya';
    fetchMock.mockReturnValueOnce(reply(401, { message: 'Authentication required' }));
    render(<OrgLandingPage />);

    expect(await screen.findByRole('heading', { name: 'Welcome, Priya' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Continue to organisation sign in' })).toHaveAttribute('href', '/org/login');
  });
});
