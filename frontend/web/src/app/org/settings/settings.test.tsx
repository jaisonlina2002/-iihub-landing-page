import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import OrgAccountSettingsPage from './account/page';
import OrgSecuritySettingsPage from './security/page';
import { ADMIN_CAN, EMAIL_LOCKED_REASON } from '@/features/organization/settings';
import { changePassword, getAccountDetails, type AccountDetails } from '@/features/identity/api/account';
import { getOrgProfile, OrgProfileError, type OrgProfileView } from '@/features/organization/api/orgProfile';

let path = '/org/settings/account';
jest.mock('next/navigation', () => ({
  usePathname: () => path,
  useRouter: () => ({ push: jest.fn() }),
}));

jest.mock('@/features/identity/api/account', () => ({
  ...jest.requireActual('@/features/identity/api/account'),
  getAccountDetails: jest.fn(),
  changePassword: jest.fn(),
}));

jest.mock('@/features/organization/api/orgProfile', () => ({
  ...jest.requireActual('@/features/organization/api/orgProfile'),
  getOrgProfile: jest.fn(),
  signOutOrg: jest.fn(),
}));

// The logo card ships on this page; the api is mocked so these tests stay offline.
jest.mock('@/features/organization/api/logo', () => ({
  ...jest.requireActual('@/features/organization/api/logo'),
  getLogoStatus: jest.fn(async () => ({ status: 'not_set' })),
  uploadLogo: jest.fn(),
  deleteLogo: jest.fn(),
}));

const mockedDetails = getAccountDetails as jest.Mock;
const mockedProfile = getOrgProfile as jest.Mock;
const mockedChangePassword = changePassword as jest.Mock;

const details: AccountDetails = {
  fullName: 'Priya Raman',
  email: 'priya@acme.test',
  phone: '',
  accountType: 'organization',
  emailVerified: true,
  phoneVerified: false,
  createdAt: '2026-10-01T10:00:00.000Z',
  dateOfBirth: '',
  hasPassword: true,
  authProvider: 'email',
};

const view: OrgProfileView = {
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
    about: null, city: null, website: null, linkedinUrl: null, contactEmail: 'hello@acme.test',
    tagline: null, industry: null, sizeBand: null, foundedYear: null, address: null,
    state: null, establishedYear: null, accreditation: null,
  },
  completeness: { percent: 50, missing: [] },
};

const section = (name: string) =>
  screen.getByRole('heading', { level: 2, name }).closest('section') as HTMLElement;
const valueOf = (sectionName: string, label: string) =>
  within(section(sectionName)).getByText(label, { selector: 'dt' }).nextElementSibling as HTMLElement;

beforeEach(() => {
  mockedDetails.mockReset().mockResolvedValue(details);
  mockedProfile.mockReset().mockResolvedValue(view);
  mockedChangePassword.mockReset();
});

describe('Organisation account settings', () => {
  beforeEach(() => {
    path = '/org/settings/account';
  });

  it('shows the organisation account as it really is', async () => {
    render(<OrgAccountSettingsPage />);

    expect(await screen.findByRole('heading', { level: 2, name: 'Organisation account' })).toBeInTheDocument();
    expect(valueOf('Organisation account', 'Name')).toHaveTextContent('Acme Labs');
    expect(valueOf('Organisation account', 'Work domain')).toHaveTextContent('acme.test');
    expect(valueOf('Organisation account', 'Status')).toHaveTextContent('Approved');
    expect(valueOf('Organisation account', 'Contact email')).toHaveTextContent('hello@acme.test');
    const org = section('Organisation account');
    expect(within(org).getByRole('link', { name: 'Edit profile' })).toHaveAttribute('href', '/org/profile-setup');
    expect(within(org).getByRole('link', { name: 'Verification status' })).toHaveAttribute('href', '/org/verification');
    expect(within(org).getByRole('link', { name: 'View public page' })).toHaveAttribute('href', '/company/acme-labs');
  });

  it('shows the admin’s sign-in details, with the email locked and the reason', async () => {
    render(<OrgAccountSettingsPage />);

    const me = (await screen.findByRole('heading', { level: 2, name: 'Your sign-in details' })).closest('section') as HTMLElement;
    expect(await within(me).findByText('priya@acme.test')).toBeInTheDocument();
    expect(within(me).getByText(EMAIL_LOCKED_REASON)).toBeInTheDocument();
    expect(within(me).queryByRole('button', { name: 'Change email' })).toBeNull();
    // The mobile can still be added or changed, as for anyone.
    expect(within(me).getByRole('button', { name: 'Add mobile' })).toBeInTheDocument();
  });

  it('shows the logo card, with the honest storage note and no logo yet', async () => {
    render(<OrgAccountSettingsPage />);

    expect(await screen.findByRole('heading', { level: 2, name: 'Page logo' })).toBeInTheDocument();
    expect(await screen.findByText(/never shown until the security scan approves it/)).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Upload logo' })).toBeInTheDocument();
  });

  it('is part of the workspace', async () => {
    render(<OrgAccountSettingsPage />);

    await screen.findByRole('heading', { level: 1, name: 'Account settings' });
    const nav = screen.getByRole('navigation', { name: 'Organisation dashboard' });
    expect(within(nav).getByRole('link', { name: 'Account settings' })).toHaveAttribute('aria-current', 'page');
  });

  it('tells a signed-out visitor to sign in', async () => {
    mockedProfile.mockRejectedValue(new OrgProfileError('Please sign in to your organisation account.', 401));
    render(<OrgAccountSettingsPage />);

    expect(await screen.findByRole('alert')).toHaveTextContent(/sign in to your organisation account/i);
  });
});

describe('Organisation security settings', () => {
  beforeEach(() => {
    path = '/org/settings/security';
  });

  it('changes the password through the shared password card', async () => {
    mockedChangePassword.mockResolvedValue({ message: 'Password changed. Other devices have been signed out.' });
    render(<OrgSecuritySettingsPage />);

    const open = await screen.findByRole('button', { name: 'Change password' });
    await waitFor(() => expect(open).toBeEnabled());
    fireEvent.click(open);
    const dialog = screen.getByRole('dialog', { name: 'Change password' });
    fireEvent.change(within(dialog).getByLabelText('Current password'), { target: { value: 'OldPass@123' } });
    fireEvent.change(within(dialog).getByLabelText('New password'), { target: { value: 'NewPass@4567' } });
    fireEvent.change(within(dialog).getByLabelText('Confirm new password'), { target: { value: 'NewPass@4567' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Update password' }));

    expect(await screen.findByText('Password changed. Other devices have been signed out.')).toBeInTheDocument();
    expect(mockedChangePassword).toHaveBeenCalledWith('OldPass@123', 'NewPass@4567');
  });

  it('cannot open the password form until the account is known', async () => {
    mockedDetails.mockResolvedValue(null);
    render(<OrgSecuritySettingsPage />);

    expect(await screen.findByRole('button', { name: 'Change password' })).toBeDisabled();
  });

  it('states the access and permissions as they really are', async () => {
    render(<OrgSecuritySettingsPage />);

    const access = (await screen.findByRole('heading', { level: 2, name: 'Access and permissions' })).closest('section') as HTMLElement;
    expect(await within(access).findByText('Organisation')).toBeInTheDocument();
    expect(within(access).getByText('Admin')).toBeInTheDocument();
    for (const item of ADMIN_CAN) expect(within(access).getByText(item)).toBeInTheDocument();
    expect(within(access).getByText(/inviting team members and assigning roles are not available/)).toBeInTheDocument();
    expect(screen.getByText(/signs you out on every other device/)).toBeInTheDocument();
  });

  it('is part of the workspace', async () => {
    render(<OrgSecuritySettingsPage />);

    await screen.findByRole('heading', { level: 1, name: 'Security settings' });
    const nav = screen.getByRole('navigation', { name: 'Organisation dashboard' });
    expect(within(nav).getByRole('link', { name: 'Security settings' })).toHaveAttribute('aria-current', 'page');
  });
});
