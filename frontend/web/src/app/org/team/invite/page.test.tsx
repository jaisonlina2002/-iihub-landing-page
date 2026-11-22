import { fireEvent, render, screen, within } from '@testing-library/react';

import InviteTeamPage from './page';
import AcceptInvitePage from '../../../invite/[token]/page';
import { sendInvitation } from '@/features/organization/invitations';
import { useMe } from '@/shared/session/useMe';

let token = 'none';
jest.mock('next/navigation', () => ({
  usePathname: () => '/org/team/invite',
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
  useParams: () => ({ token }),
}));
jest.mock('@/shared/layout/AppShell', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
jest.mock('@/shared/session/useMe', () => ({ useMe: jest.fn() }));
const meMock = useMe as jest.Mock;

beforeEach(() => {
  window.localStorage.clear();
  meMock.mockReturnValue({ me: { username: 'asha' }, error: null });
});

describe('Invite your team (preview)', () => {
  it('sits inside the organisation workspace and goes back to the dashboard', async () => {
    render(<InviteTeamPage />);
    expect(screen.getByRole('navigation', { name: 'Organisation dashboard' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Back to the dashboard/ })).toHaveAttribute('href', '/org/dashboard');
    expect(screen.getByText(/Preview only: invitations are not emailed yet/)).toBeInTheDocument();
  });

  it('saves an invitation to the pending list', async () => {
    render(<InviteTeamPage />);
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'Ravi@Acme.test' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send invitation' }));
    const pending = (await screen.findByRole('heading', { name: 'Pending invitations' })).closest('section') as HTMLElement;
    expect(await within(pending).findByText('ravi@acme.test')).toBeInTheDocument();
  });
});

describe('Accept an invitation (preview)', () => {
  it('asks a signed-out visitor to sign in with the invited email first', async () => {
    const invite = await sendInvitation('ravi@acme.test', 'member');
    token = invite.id;
    meMock.mockReturnValue({ me: null, error: 'Please sign in.' });
    render(<AcceptInvitePage />);

    expect(await screen.findByText('Sign in with ravi@acme.test to accept this invitation.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Sign in to accept' })).toHaveAttribute(
      'href',
      `/login?next=${encodeURIComponent(`/invite/${invite.id}`)}`,
    );
    expect(screen.queryByRole('button', { name: 'Accept' })).toBeNull();
  });

  it('lets a signed-in person accept, once', async () => {
    const invite = await sendInvitation('ravi@acme.test', 'member');
    token = invite.id;
    render(<AcceptInvitePage />);

    fireEvent.click(await screen.findByRole('button', { name: 'Accept' }));
    expect(await screen.findByRole('heading', { name: 'Invitation accepted' })).toBeInTheDocument();
  });

  it('says when a link is not valid', async () => {
    token = 'no-such-invite';
    render(<AcceptInvitePage />);
    expect(await screen.findByRole('heading', { name: 'Link not valid' })).toBeInTheDocument();
  });
});
