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

// The notifications bell fetches from the API; this test checks the empty state.
const fetchNotifications = jest.fn();
const fetchNotificationCount = jest.fn();
jest.mock('@/lib/api/notifications', () => ({
  listNotifications: (...args: unknown[]) => fetchNotifications(...args),
  notificationHasUnread: (...args: unknown[]) => fetchNotificationCount(...args),
  markNotificationRead: jest.fn(),
  markAllNotificationsRead: jest.fn(),
}));

beforeEach(() => {
  fetchNotifications.mockResolvedValue({ notifications: [], nextCursor: null });
  fetchNotificationCount.mockResolvedValue({ unreadCount: 0 });
});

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

  it('has one navy bar: logo, search, wallet, messages, bell and the account pill, and nothing twice', async () => {
    await renderShell();

    expect(screen.getByRole('link', { name: 'I2HUB home' })).toHaveAttribute('href', '/feed');
    // The product is out of beta: no badge on the bar any more.
    expect(screen.queryByText('Beta')).toBeNull();

    // No second row of tabs and no row of links that repeats the wallet chip
    // and the account menu. Posting starts from the feed's composer now, so the
    // bar has no primary call to action of its own.
    expect(screen.queryByRole('navigation', { name: 'Sections' })).toBeNull();
    expect(screen.queryByRole('link', { name: /Create (a )?post/i })).toBeNull();
    expect(screen.getAllByRole('link', { name: /^Wallet/ })).toHaveLength(1);

    expect(screen.getByRole('search', { name: 'Search I2HUB' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Messages' })).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByRole('button', { name: 'Notifications' })).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByRole('link', { name: 'Wallet: 14 credits' })).toHaveAttribute('href', '/wallet');
    expect(screen.getByRole('button', { name: 'My account menu' })).toHaveAttribute('aria-expanded', 'false');
    // Sign out and "My account" are not loose in the bar: the pill's menu holds them.
    expect(screen.queryByRole('button', { name: 'Sign out' })).toBeNull();
    expect(screen.queryByText('My account')).toBeNull();
  });

  describe('search', () => {
    it('submits the typed words to the search page', async () => {
      await renderShell();
      const form = screen.getByRole('search', { name: 'Search I2HUB' });
      const field = within(form).getByLabelText('Search posts, people and colleges');

      fireEvent.change(field, { target: { value: '  thesis  ' } });
      fireEvent.submit(form);

      expect(push).toHaveBeenCalledWith('/search?q=thesis');
    });

    it('goes to the bare search page when the field is empty', async () => {
      await renderShell();
      const form = screen.getByRole('search', { name: 'Search I2HUB' });

      fireEvent.change(within(form).getByLabelText('Search posts, people and colleges'), { target: { value: '   ' } });
      fireEvent.submit(form);

      expect(push).toHaveBeenCalledWith('/search');
    });

    it('has an icon that opens the search page where the bar has no room for a field', async () => {
      await renderShell();
      const icon = screen.getByRole('link', { name: 'Search I2HUB' });
      expect(icon).toHaveAttribute('href', '/search');
      // The field and the icon are never both visible: CSS picks one by width.
      expect(icon.className).toContain('sm:hidden');
    });
  });

  describe('the messages icon', () => {
    const messages = () => screen.getByRole('button', { name: 'Messages' });

    it('opens an honest empty state, not a made-up unread count', async () => {
      await renderShell();
      expect(messages()).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByRole('dialog', { name: 'Messages' })).toBeNull();

      fireEvent.click(messages());

      expect(messages()).toHaveAttribute('aria-expanded', 'true');
      const panel = within(screen.getByRole('dialog', { name: 'Messages' }));
      expect(panel.getByText('No conversations yet')).toBeInTheDocument();
      expect(panel.getByText(/will appear here once workspaces are live/i)).toBeInTheDocument();
      expect(panel.queryByText(/^\d+$/)).toBeNull();
    });

    it('closes on Escape and returns focus to the icon', async () => {
      await renderShell();
      fireEvent.click(messages());
      fireEvent.keyDown(document, { key: 'Escape' });

      expect(messages()).toHaveAttribute('aria-expanded', 'false');
      expect(messages()).toHaveFocus();
    });
  });

  describe('the notification bell', () => {
    const bell = () => screen.getByRole('button', { name: 'Notifications' });

    it('opens an honest empty state, not a made-up unread count', async () => {
      fetchNotifications.mockResolvedValue({ notifications: [], nextCursor: null });
      fetchNotificationCount.mockResolvedValue(0);
      await renderShell();
      expect(bell()).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByRole('dialog', { name: 'Notifications' })).toBeNull();

      fireEvent.click(bell());

      expect(bell()).toHaveAttribute('aria-expanded', 'true');
      const panel = within(screen.getByRole('dialog', { name: 'Notifications' }));
      expect(panel.getByText("You're all caught up")).toBeInTheDocument();
      expect(panel.getByRole('link', { name: 'View all notifications' })).toHaveAttribute(
        'href',
        '/notifications',
      );
      // No badge anywhere: there is no notifications service yet.
      expect(panel.queryByText(/^\d+$/)).toBeNull();
    });

    it('closes on Escape and returns focus to the bell', async () => {
      await renderShell();
      fireEvent.click(bell());
      fireEvent.keyDown(document, { key: 'Escape' });

      expect(bell()).toHaveAttribute('aria-expanded', 'false');
      expect(bell()).toHaveFocus();
    });

    it('closes on a click elsewhere', async () => {
      await renderShell(
        <div>
          <p>elsewhere</p>
          <AppShell>content</AppShell>
        </div>,
      );
      fireEvent.click(bell());
      fireEvent.mouseDown(screen.getByText('elsewhere'));

      expect(screen.queryByRole('dialog', { name: 'Notifications' })).toBeNull();
    });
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

    it('is one pill: the menu icon and the photo are inside the same button', async () => {
      const { container } = await renderShell();
      const pill = screen.getByRole('button', { name: 'My account menu' });
      expect(pill.querySelector('svg')).not.toBeNull();
      expect(pill.querySelector('img[src="https://img.example/asha.jpg"]')).not.toBeNull();
      expect(container.querySelectorAll('header button[aria-hidden="true"]')).toHaveLength(0);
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
      openMenu();
      await act(async () => {
        fireEvent.click(within(menuPanel()).getByRole('button', { name: 'Sign out' }));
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

  it('never offers Post from the bar itself, on any page', async () => {
    for (const p of ['/feed', '/create', '/wallet', '/settings']) {
      path = p;
      const { unmount } = await renderShell();
      // Posting is the feed composer's job; the bar keeps search, the bell and
      // the account pill on every screen.
      expect(screen.queryByRole('link', { name: /Create (a )?post/i })).toBeNull();
      expect(screen.getByRole('search', { name: 'Search I2HUB' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Messages' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Notifications' })).toBeInTheDocument();
      unmount();
    }
  });

  describe('for an organisation', () => {
    it('has its own links in the bar and strip, no Post or balance, and Sign out', async () => {
      path = '/org/dashboard';
      await renderShell(<AppShell variant="org" credits={5}>content</AppShell>);

      const bar = screen.getByRole('navigation', { name: 'Main' });
      expect(screen.queryByRole('navigation', { name: 'Sections' })).toBeNull();
      expect(names(bar)).toEqual(['My page', 'Dashboard', 'Edit page']);
      expect(within(bar).getByRole('link', { name: 'Dashboard' })).toHaveAttribute('aria-current', 'page');
      expect(screen.queryByRole('link', { name: /Create (a )?post/i })).toBeNull();
      expect(screen.getByRole('search', { name: 'Search I2HUB' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Notifications' })).toBeInTheDocument();
      expect(screen.queryByText(/^Wallet:/)).toBeNull();
      expect(fetchCreditState).not.toHaveBeenCalled();

      openMenu();
      await act(async () => {
        fireEvent.click(within(menuPanel()).getByRole('button', { name: 'Sign out' }));
      });
      expect(push).toHaveBeenCalledWith('/org/login');
    });
  });
});
