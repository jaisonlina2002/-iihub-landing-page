import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import OrgProfileSetupPage from './page';

const push = jest.fn();
const replace = jest.fn();
jest.mock('next/navigation', () => ({
  usePathname: () => '/org/profile-setup',
  useRouter: () => ({ push, replace }),
}));

const view = (overrides: Record<string, unknown> = {}) => ({
  kind: 'organization',
  id: 'org-1',
  name: 'Acme Labs',
  domain: 'acme.test',
  status: 'approved',
  verified: true,
  statusReason: null,
  logoUrl: null,
  coverUrl: null,
  profile: {
    about: null, city: null, website: null, linkedinUrl: null, contactEmail: null,
    tagline: null, industry: null, sizeBand: null, foundedYear: null, address: null,
    state: null, establishedYear: null, accreditation: null,
  },
  completeness: { percent: 0, missing: ['about', 'city', 'website', 'industry', 'sizeBand'] },
  ...overrides,
});

const reply = (status: number, body: unknown) =>
  Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body) } as Response);

const next = () => fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

describe('Organisation profile setup', () => {
  const fetchMock = jest.fn();
  beforeEach(() => {
    fetchMock.mockReset();
    push.mockReset();
    replace.mockReset();
    window.localStorage.clear();
    global.fetch = fetchMock as unknown as typeof fetch;
  });

  it('opens on step 1 with the preview showing what is missing', async () => {
    fetchMock.mockReturnValueOnce(reply(200, view()));
    render(<OrgProfileSetupPage />);

    expect(await screen.findByRole('heading', { name: 'About' })).toBeInTheDocument();
    expect(screen.getByText(/Profile 0% complete/)).toBeInTheDocument();
    expect(screen.getByText(/Missing: About, City, Website, Industry, Company size/)).toBeInTheDocument();
    expect(screen.getByLabelText('Tagline')).toBeInTheDocument();
    expect(screen.getByLabelText('Our mission')).toBeInTheDocument();
    expect(screen.getByLabelText('Products and services')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '+ What we do' })).toBeInTheDocument();
    expect(screen.queryByLabelText('City')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Accreditation')).not.toBeInTheDocument();
    expect(screen.getByText(/Domain verified: acme.test/)).toBeInTheDocument();
    expect(screen.getByText('Logo and cover banner')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Upload logo' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Add a cover banner/ })).toBeInTheDocument();
  });

  it('shows the institute fields instead for an institute', async () => {
    fetchMock
      .mockReturnValueOnce(reply(200, view({ kind: 'institution', name: 'City College' })))
      .mockReturnValueOnce(reply(200, view({ kind: 'institution', name: 'City College' })));
    render(<OrgProfileSetupPage />);

    await screen.findByLabelText('About');
    expect(screen.queryByLabelText('Tagline')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Programmes and courses')).toBeInTheDocument();
    next();
    expect(await screen.findByLabelText('Accreditation')).toBeInTheDocument();
    expect(screen.getByLabelText('Affiliated to')).toBeInTheDocument();
    expect(screen.getByLabelText('PIN code')).toBeInTheDocument();
    expect(screen.queryByRole('radiogroup', { name: 'Funding stage' })).not.toBeInTheDocument();
    expect(screen.getByLabelText('State')).toBeInTheDocument();
    expect(screen.queryByLabelText('Company size')).not.toBeInTheDocument();
  });

  it('a company has funding stage and business model on the details step, and links and a phone on the last', async () => {
    fetchMock.mockReturnValueOnce(reply(200, view())).mockReturnValueOnce(reply(200, view())).mockReturnValueOnce(reply(200, view()));
    render(<OrgProfileSetupPage />);

    await screen.findByLabelText('About');
    next();
    expect(await screen.findByRole('radiogroup', { name: 'Funding stage' })).toBeInTheDocument();
    expect(screen.getByRole('radiogroup', { name: 'Business model' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: 'Seed' }));
    expect(screen.getByRole('radio', { name: 'Seed' })).toBeChecked();
    fireEvent.change(screen.getByLabelText('PIN code'), { target: { value: '6000a01' } });
    expect(screen.getByLabelText('PIN code')).toHaveValue('600001');
    next();
    for (const label of ['Website', 'LinkedIn', 'X (Twitter)', 'Instagram', 'YouTube', 'Careers page', 'Contact email', 'Contact phone']) {
      expect(await screen.findByLabelText(label)).toBeInTheDocument();
    }
    fireEvent.change(screen.getByLabelText('Contact phone'), { target: { value: '98765-43210' } });
    expect(screen.getByLabelText('Contact phone')).toHaveValue('9876543210');
  });

  it('saves the whole form for the kind, with empty text sent to clear, and moves on', async () => {
    fetchMock
      .mockReturnValueOnce(reply(200, view()))
      .mockReturnValueOnce(reply(200, view()))
      .mockReturnValueOnce(
        reply(200, view({ profile: { ...view().profile, city: 'Kochi' }, completeness: { percent: 20, missing: ['about'] } })),
      );
    render(<OrgProfileSetupPage />);

    await screen.findByLabelText('About');
    next(); // saves step 1, opens step 2
    fireEvent.change(await screen.findByLabelText('City'), { target: { value: ' Kochi ' } });
    fireEvent.change(screen.getByLabelText('Founded in'), { target: { value: '20a19' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText(/Saved\. You can continue later/)).toBeInTheDocument();
    const [url, init] = fetchMock.mock.calls[2];
    expect(url).toMatch(/\/api\/org\/profile$/);
    expect(init.method).toBe('PUT');
    expect(init.credentials).toBe('include');
    const body = JSON.parse(init.body);
    expect(body).toMatchObject({ city: 'Kochi', foundedYear: 2019, tagline: '', about: '' });
    expect(body).not.toHaveProperty('accreditation');
    expect(screen.getByText(/Profile 20% complete/)).toBeInTheDocument();
  });

  it('stays on the step and shows the server message when a save is refused', async () => {
    fetchMock
      .mockReturnValueOnce(reply(200, view()))
      .mockReturnValueOnce(reply(400, { message: ['Enter a website that starts with https://.'] }));
    render(<OrgProfileSetupPage />);

    await screen.findByLabelText('About');
    next();
    expect(await screen.findByRole('alert')).toHaveTextContent('Enter a website that starts with https://.');
    expect(screen.getByLabelText('About')).toBeInTheDocument();
  });

  it('replaces raw validator text from the server with a plain sentence', async () => {
    fetchMock
      .mockReturnValueOnce(reply(200, view()))
      .mockReturnValueOnce(reply(400, { message: ['website must be a URL address'] }));
    render(<OrgProfileSetupPage />);

    await screen.findByLabelText('About');
    next();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Please check the details you entered and try again.',
    );
  });

  it('finishes on step 3 and goes to the dashboard', async () => {
    fetchMock.mockReturnValue(reply(200, view()));
    render(<OrgProfileSetupPage />);

    await screen.findByLabelText('About');
    next();
    await screen.findByLabelText('City');
    next();
    await screen.findByLabelText('Website');
    expect(screen.getByLabelText('Contact email')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Finish' }));

    await waitFor(() => expect(replace).toHaveBeenCalledWith('/feed'));
  });

  it('comes back to the step it was left on', async () => {
    window.localStorage.setItem('i2hub.orgSetup.step', '3');
    fetchMock.mockReturnValueOnce(reply(200, view()));
    render(<OrgProfileSetupPage />);

    expect(await screen.findByLabelText('Website')).toBeInTheDocument();
  });

  it('tells a signed-out visitor to sign in', async () => {
    fetchMock.mockReturnValueOnce(reply(401, { message: 'Authentication required' }));
    render(<OrgProfileSetupPage />);

    expect(await screen.findByRole('alert')).toHaveTextContent(/sign in to your organisation account/i);
    await waitFor(() =>
      expect(screen.getByRole('link', { name: 'Organisation sign in' })).toHaveAttribute('href', '/org/login'),
    );
  });

  it('explains when the organisation is suspended', async () => {
    fetchMock.mockReturnValueOnce(
      reply(200, view({ status: 'suspended', statusReason: 'Reported for impersonation' })),
    );
    render(<OrgProfileSetupPage />);

    // The skeleton (itself a busy status region) gives way to the form first.
    await waitFor(() => expect(screen.queryByTestId('setup-skeleton')).toBeNull());
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Your organisation is suspended. Reason: Reported for impersonation',
    );
  });
});
