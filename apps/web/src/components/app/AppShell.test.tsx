import { act, fireEvent, render, screen, within } from '@testing-library/react';

import AppShell from './AppShell';

const push = jest.fn();
let path = '/feed';
jest.mock('next/navigation', () => ({
  usePathname: () => path,
  useRouter: () => ({ push }),
}));

const signOutOrg = jest.fn();
jest.mock('@/lib/api/orgProfile', () => ({
  signOutOrg: (...args: unknown[]) => signOutOrg(...args),
}));

let me: { username: string; avatarUrl: string; location: string } | null = null;
jest.mock('./useMe', () => ({
  useMe: () => ({ me, error: null }),
}));

const fetchCreditState = jest.fn();
jest.mock('@/lib/posts/credits', () => ({
  fetchCreditState: (...args: unknown[]) => fetchCreditState(...args),
}));

// The profile side panel and editor fetch their own data; this test is about the bar.
jest.mock('./ProfileDrawer', () => ({ __esModule: true, default: () => <div role="dialog" aria-label="My Profile" /> }));
jest.mock('./ProfileEditor', () => ({ __esModule: true, default: () => null }));

const ready = (balance: number) => ({
  status: 'ready',
  summary: { accountType: 'individual', balance, canPublish: balance > 0 },
});

async function renderShell(ui = <AppShell>content</AppShell>) {
  const view = render(ui);
  await act(async () => undefined);
  return view;
}

const openMenu = () => fireEvent.click(screen.getByRole('button', { name: 'My account menu' }));
/** The open account menu itself. */
const menuPanel = () =>
  document.getElementById(screen.getByRole('button', { name: 'My account menu' }).getAttribute('aria-controls')!) as HTMLElement;
const names = (nav: HTMLElement) => within(nav).getAllByRole('link').map((l) => l.textContent?.trim());

describe('The signed-in header (the Stitch home-feed design)', () => {
  beforeEach(() => {
    push.mockReset();
    signOutOrg.mockReset();
    signOutOrg.mockResolvedValue(undefined);
    fetchCreditState.mockReset();
    fetchCreditState.mockResolvedValue(ready(14));
    path = '/feed';
    me = { username: 'asha.k', avatarUrl: 'https://img.example/asha.jpg', location: 'Chennai' };
  });

  it('has one navy bar: logo, Beta, wallet, Post, My account, Sign out, and nothing twice', async () => {
    await renderShell();

    expect(screen.getByRole('link', { name: 'I2HUB home' })).toHaveAttribute('href', '/feed');
    expect(screen.getByText('Beta')).toBeInTheDocument();

    // No second row of tabs and no row of links that repeats the Post button,
    // the wallet chip and the account menu.
    expect(screen.queryByRole('navigation', { name: 'Sections' })).toBeNull();
    expect(screen.getAllByRole('link', { name: /Create (a )?post/i })).toHaveLength(1);
    expect(screen.getAllByRole('link', { name: /^Wallet/ })).toHaveLength(1);

    expect(screen.getByRole('link', { name: 'Wallet: 14 credits' })).toHaveAttribute('href', '/wallet');
    expect(screen.getByRole('link', { name: 'Create a post' })).toHaveAttribute('href', '/create');
    expect(screen.getByRole('button', { name: 'My account menu' })).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeInTheDocument();
  });

  it('marks the wallet chip when you are on the wallet page', async () => {
    path = '/wallet';
    await renderShell();
    expect(screen.getByRole('link', { name: 'Wallet: 14 credits' })).toHaveAttribute('aria-current', 'page');
  });

  it('shows the person\'s profile photo at the right of the bar, and the person icon when there is none', async () => {
    const { container, unmount } = await renderShell();
    expect(container.querySelector('header img[src="https://img.example/asha.jpg"]')).not.toBeNull();
    unmount();

    me = { username: 'asha.k', avatarUrl: '', location: '' };
    const second = await renderShell();
    expect(second.container.querySelector('header img[src*="img.example"]')).toBeNull();
    expect(second.container.querySelector('header span.bg-\\[\\#3525cd\\] svg')).not.toBeNull();
  });

  describe('the My account menu', () => {
    it('holds profile, settings & privacy and wallet (with the balance)', async () => {
      await renderShell();
      openMenu();

      const trigger = screen.getByRole('button', { name: 'My account menu' });
      expect(trigger).toHaveAttribute('aria-expanded', 'true');
      const panel = within(menuPanel());
      expect(panel.getByText('asha.k')).toBeInTheDocument();
      expect(panel.getByText('Chennai')).toBeInTheDocument();
      expect(panel.getByRole('button', { name: 'My profile' })).toBeInTheDocument();
      expect(panel.queryByRole('link', { name: 'My account' })).toBeNull();
      expect(panel.getByRole('link', { name: 'Settings & privacy' })).toHaveAttribute('href', '/settings');
      expect(panel.getByRole('link', { name: /^Wallet\s*14 credits$/ })).toHaveAttribute('href', '/wallet');
    });

    it('opens from the photo as well as from the words', async () => {
      const { container } = await renderShell();
      const photoButton = container.querySelector('header button[aria-hidden="true"]') as HTMLElement;
      fireEvent.click(photoButton);
      expect(screen.getByRole('button', { name: 'My account menu' })).toHaveAttribute('aria-expanded', 'true');
    });

    it('My profile opens the profile panel and closes the menu', async () => {
      await renderShell();
      openMenu();
      expect(screen.queryByRole('dialog', { name: 'My Profile' })).toBeNull();

      fireEvent.click(within(menuPanel()).getByRole('button', { name: 'My profile' }));
      expect(screen.getByRole('dialog', { name: 'My Profile' })).toBeInTheDocument();
      expect(screen.queryByRole('link', { name: 'Settings & privacy' })).toBeNull();
    });

    it('closes on Escape (focus returns to the button) and on a click elsewhere', async () => {
      await renderShell(
        <div>
          <p>elsewhere</p>
          <AppShell>content</AppShell>
        </div>,
      );
      const button = screen.getByRole('button', { name: 'My account menu' });

      openMenu();
      fireEvent.keyDown(document, { key: 'Escape' });
      expect(button).toHaveAttribute('aria-expanded', 'false');
      expect(button).toHaveFocus();

      openMenu();
      expect(screen.getByRole('link', { name: 'Settings & privacy' })).toBeInTheDocument();
      fireEvent.mouseDown(screen.getByText('elsewhere'));
      expect(screen.queryByRole('link', { name: 'Settings & privacy' })).toBeNull();
    });

    it('Sign out signs out and goes to the member sign-in', async () => {
      await renderShell();
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
      });

      expect(signOutOrg).toHaveBeenCalledTimes(1);
      expect(push).toHaveBeenCalledWith('/login');
    });
  });

  describe('the wallet balance', () => {
    it('is the same on every page, because the header loads it itself', async () => {
      for (const p of ['/feed', '/create', '/wallet', '/settings']) {
        path = p;
        fetchCreditState.mockClear();
        const { unmount } = await renderShell();
        expect(fetchCreditState).toHaveBeenCalledTimes(1);
        expect(screen.getByText('Wallet: 14 credits')).toBeInTheDocument();
        unmount();
      }
    });

    it('uses a balance the page already has, without asking again', async () => {
      await renderShell(<AppShell credits={1}>content</AppShell>);
      expect(fetchCreditState).not.toHaveBeenCalled();
      expect(screen.getByText('Wallet: 1 credit')).toBeInTheDocument();
    });

    it('shows no chip when the balance is unknown', async () => {
      fetchCreditState.mockResolvedValue({ status: 'unknown' });
      await renderShell();
      expect(screen.queryByText(/^Wallet:/)).toBeNull();
    });
  });

  it('does not offer Post on the page where you are already writing one', async () => {
    path = '/create';
    await renderShell();
    expect(screen.queryByRole('link', { name: 'Create a post' })).toBeNull();
  });

  describe('for an organisation', () => {
    it('has its own links in the bar and strip, no Post or balance, and Sign out', async () => {
      path = '/org/dashboard';
      await renderShell(<AppShell variant="org" credits={5}>content</AppShell>);

      const bar = screen.getByRole('navigation', { name: 'Main' });
      expect(screen.queryByRole('navigation', { name: 'Sections' })).toBeNull();
      expect(names(bar)).toEqual(['My page', 'Dashboard', 'Edit page']);
      expect(within(bar).getByRole('link', { name: 'Dashboard' })).toHaveAttribute('aria-current', 'page');
      expect(screen.queryByRole('link', { name: 'Create a post' })).toBeNull();
      expect(screen.queryByText(/^Wallet:/)).toBeNull();
      expect(fetchCreditState).not.toHaveBeenCalled();

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
      });
      expect(push).toHaveBeenCalledWith('/org/login');
    });
  });
});
