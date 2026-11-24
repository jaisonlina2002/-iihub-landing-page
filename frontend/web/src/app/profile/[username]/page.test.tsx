import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';

import { ApiError } from '@/shared/api-client/client';

import PersonProfilePage from './page';

jest.mock('next/navigation', () => ({
  usePathname: () => '/profile/asha',
  useRouter: () => ({ push: jest.fn() }),
  useParams: () => ({ username: 'asha' }),
}));
jest.mock('@/shared/layout/AppShell', () => ({
  __esModule: true,
  default: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
jest.mock('@/features/relationship/components/ConnectButton', () => ({
  __esModule: true,
  // The real one adds the page's menu items (Block) to its own "⋯" menu.
  default: ({ name, menuItems = [] }: { name: string; menuItems?: Array<{ label: string; onSelect: () => void }> }) => {
    const MoreMenu = jest.requireActual('@/shared/ui/MoreMenu').default;
    return (
      <>
        <button type="button">Connect</button>
        {menuItems.length ? <MoreMenu label={`More actions for ${name}`} items={menuItems} /> : null}
      </>
    );
  },
}));

const fetchPersonProfile = jest.fn();
jest.mock('@/features/profile/api/people', () => ({ fetchPersonProfile: (...a: unknown[]) => fetchPersonProfile(...a) }));
const blockPerson = jest.fn();
const unblockPerson = jest.fn();
jest.mock('@/features/relationship/api/network', () => ({
  blockPerson: (...a: unknown[]) => blockPerson(...a),
  unblockPerson: (...a: unknown[]) => unblockPerson(...a),
}));

const full = (over = {}) => ({
  id: 'u1',
  username: 'asha',
  fullName: 'Asha Rao',
  avatarUrl: null,
  isSelf: false,
  relationship: { state: 'none' },
  view: 'full',
  location: 'Chennai',
  bio: 'I build solar dryers.',
  personas: ['student'],
  skills: ['python'],
  education: [{ institution: 'IIT Madras', level: 'bachelor', degree: 'B.Tech', startYear: 2021, endYear: 2025, verified: true }],
  experience: [{ organisation: 'Acme Labs', title: 'Intern', startYear: 2024, endYear: null, verified: false }],
  languages: [],
  certifications: [],
  linkedin: null,
  portfolio: null,
  ...over,
});

describe('Another person\'s profile', () => {
  beforeEach(() => {
    fetchPersonProfile.mockReset();
    blockPerson.mockReset().mockResolvedValue({});
    unblockPerson.mockReset().mockResolvedValue({});
  });

  it('shows a profile-shaped skeleton while it loads, then the profile', async () => {
    let answer!: (value: unknown) => void;
    fetchPersonProfile.mockReturnValue(new Promise((r) => (answer = r)));
    render(<PersonProfilePage />);

    const skeleton = screen.getByTestId('profile-skeleton');
    expect(skeleton).toHaveAttribute('aria-busy', 'true');
    expect(within(skeleton).getByText('Loading profile…')).toHaveClass('sr-only');
    expect(within(skeleton).queryByRole('button')).toBeNull();

    answer(full());
    expect(await screen.findByRole('heading', { name: /Asha Rao/ })).toBeInTheDocument();
    expect(screen.queryByTestId('profile-skeleton')).toBeNull();
  });

  it('shows the skeleton again on Try again after a failed load', async () => {
    fetchPersonProfile.mockRejectedValueOnce(new Error('The server is down.'));
    render(<PersonProfilePage />);
    await screen.findByRole('alert');

    fetchPersonProfile.mockReturnValue(new Promise(() => undefined));
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(screen.getByTestId('profile-skeleton')).toHaveAttribute('aria-busy', 'true');
  });

  it('shows the whole profile with Connect and Block', async () => {
    fetchPersonProfile.mockResolvedValue(full());
    render(<PersonProfilePage />);

    expect(await screen.findByRole('heading', { level: 1, name: /Asha Rao/ })).toBeInTheDocument();
    expect(screen.getByText('I build solar dryers.')).toBeInTheDocument();
    expect(screen.getByText('IIT Madras')).toBeInTheDocument();
    expect(screen.getByText('Intern')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Connect' })).toBeInTheDocument();
    expect(fetchPersonProfile).toHaveBeenCalledWith('asha');
  });

  it('shows only the card when the rest is private', async () => {
    fetchPersonProfile.mockResolvedValue({ id: 'u1', username: 'asha', fullName: 'Asha Rao', avatarUrl: null, isSelf: false, relationship: { state: 'none' }, view: 'card', headline: 'Data Analyst · Acme Labs' });
    render(<PersonProfilePage />);

    expect(await screen.findByText('This profile is private. Connect to see the full profile.')).toBeInTheDocument();
    expect(screen.getByText('Data Analyst · Acme Labs')).toBeInTheDocument();
    expect(screen.queryByText('About')).toBeNull();
  });

  it('blocks in two steps and then reloads', async () => {
    fetchPersonProfile.mockResolvedValue(full());
    render(<PersonProfilePage />);

    // Block lives in the More menu and asks first.
    await userEvent.click(await screen.findByRole('button', { name: /^More actions for / }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Block' }));
    expect(blockPerson).not.toHaveBeenCalled();
    expect(screen.getByRole('alertdialog')).toHaveTextContent(/won.t be able to see your profile/);
    await userEvent.click(screen.getByRole('button', { name: 'Confirm block' }));
    expect(blockPerson).toHaveBeenCalledWith('u1');
    expect(fetchPersonProfile).toHaveBeenCalledTimes(2);
  });

  it('offers Unblock for someone already blocked, and no Connect', async () => {
    fetchPersonProfile.mockResolvedValue(full({ relationship: { state: 'blocked', id: 'c1' }, view: 'card' }));
    render(<PersonProfilePage />);

    await userEvent.click(await screen.findByRole('button', { name: 'Unblock' }));
    expect(unblockPerson).toHaveBeenCalledWith('u1');
    expect(screen.queryByRole('button', { name: 'Connect' })).toBeNull();
  });

  it('marks your own profile and offers no actions', async () => {
    fetchPersonProfile.mockResolvedValue(full({ isSelf: true, relationship: { state: 'self' } }));
    render(<PersonProfilePage />);

    expect(await screen.findByText('This is how others see you')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^More actions for / })).toBeNull();
  });

  it('says the profile is not available on a 404', async () => {
    fetchPersonProfile.mockRejectedValue(new ApiError('Person not found', { status: 404 }));
    render(<PersonProfilePage />);

    expect(await screen.findByText("This profile isn't available")).toBeInTheDocument();
  });
});
