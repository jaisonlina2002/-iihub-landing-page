import { act, fireEvent, render, screen, within } from '@testing-library/react';

import AppShell from './AppShell';

const push = jest.fn();
const replace = jest.fn();
let path = '/feed';
jest.mock('next/navigation', () => ({
  usePathname: () => path,
  useRouter: () => ({ push, replace }),
}));

const signOutOrg = jest.fn();
// The organisation's own page details (name, kind, slug) for its menu; unknown by default.
let orgProfile: unknown = null;
jest.mock('@/features/organization/api/orgProfile', () => ({
  signOutOrg: (...args: unknown[]) => signOutOrg(...args),
  getOrgProfile: () => (orgProfile ? Promise.resolve(orgProfile) : Promise.reject(new Error('not needed here'))),
}));

let me: { username: string; avatarUrl: string; location: string } | null = null;
jest.mock('../session/useMe', () => ({
  useMe: () => ({ me, error: null }),
}));

const fetchCreditState = jest.fn();
jest.mock('@/features/wallet/credits', () => ({
  fetchCreditState: (...args: unknown[]) => fetchCreditState(...args),
}));

const fetchUnreadCount = jest.fn();
const fetchNotifications = jest.fn();
jest.mock('@/features/notification/api/notifications', () => ({
  fetchUnreadCount: (...args: unknown[]) => fetchUnreadCount(...args),
  fetchNotifications: (...args: unknown[]) => fetchNotifications(...args),
  markNotificationRead: jest.fn(),
  markAllNotificationsRead: jest.fn(),
}));
jest.mock('@/features/notification/useNotificationsSocket', () => ({
  useNotificationsSocket: () => undefined,
}));

// The bar's Messages button: its own unread count and chat list.
const fetchChatUnread = jest.fn().mockResolvedValue(0);
const fetchInbox = jest.fn().mockResolvedValue({ items: [], nextCursor: null });
jest.mock('@/features/messaging/api/messaging', () => ({
  ...jest.requireActual('@/features/messaging/api/messaging'),
  fetchUnread: (...args: unknown[]) => fetchChatUnread(...args),
  fetchInbox: (...args: unknown[]) => fetchInbox(...args),
}));
jest.mock('@/features/messaging/hooks/useChatSocket', () => ({ useChatSocket: () => undefined }));

// The profile side panel and editor fetch their own data; this test is about the bar.
jest.mock('../../features/profile/components/ProfileDrawer', () => ({ __esModule: true, default: () => <div role="dialog" aria-label="My Profile" /> }));
jest.mock('../../features/profile/components/ProfileEditor', () => ({ __esModule: true, default: () => null }));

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
    fetchUnreadCount.mockReset();
    fetchUnreadCount.mockResolvedValue(0);
    fetchNotifications.mockReset();
    fetchNotifications.mockResolvedValue({
      items: [],
      total: 0,
      page: 1,
      limit: 20,
      unreadCount: 0,
    });
    path = '/feed';
    me = { username: 'asha.k', avatarUrl: 'https://img.example/asha.jpg', location: 'Chennai' };
  });

  it('has one navy bar: logo, search, wallet, messages, bell and the account pill, and nothing twice', async () => {
    await renderShell();

    expect(screen.getByRole('link', { name: 'I2HUB home' })).toHaveAttribute('href', '/feed');
    // The product is out of beta: no badge on the bar any more.
    expect(screen.queryByText('Beta')).toBeNull();

    // No second row of tabs and no row of links that repeats the wallet chip
    // and the account menu. Posting lives ON the bar now: one "+ Post" beside
    // the bell and the account pill.
    expect(screen.queryByRole('navigation', { name: 'Sections' })).toBeNull();
    expect(screen.getAllByRole('link', { name: /Create (a )?post/i })).toHaveLength(1);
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

    it('focuses the field when clicked, never navigating to the create page', async () => {
      await renderShell();
      const form = screen.getByRole('search', { name: 'Search I2HUB' });
      const field = within(form).getByLabelText('Search posts, people and colleges');
      fireEvent.click(field);
      expect(document.activeElement).toBe(field);
      expect(push).not.toHaveBeenCalled();
    });

    it('has an icon that opens the search page where the bar has no room for a field', async () => {
      await renderShell();
      const icon = screen.getByRole('button', { name: 'Search I2HUB' });
      fireEvent.click(icon);
      expect(push).toHaveBeenCalledWith('/search');
      // The field and the icon are never both visible: CSS picks one by width.
      expect(icon.className).toContain('sm:hidden');
    });
  });

  describe('the messages icon', () => {
    const messages = () => screen.getByRole('button', { name: 'Messages' });

    it('opens the chat list; with no chats, an honest empty state and no count', async () => {
      await renderShell();
      expect(messages()).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByRole('dialog', { name: 'Messages' })).toBeNull();

      await act(async () => {
        fireEvent.click(messages());
      });

      expect(messages()).toHaveAttribute('aria-expanded', 'true');
      const panel = within(screen.getByRole('dialog', { name: 'Messages' }));
      expect(panel.getByText('No conversations yet')).toBeInTheDocument();
      expect(panel.getByRole('link', { name: 'See all messages' })).toHaveAttribute('href', '/messages');
      expect(panel.queryByText(/^\d+$/)).toBeNull();
    });

    it('lists all chats newest first, with the unread total on the icon', async () => {
      fetchChatUnread.mockResolvedValueOnce(3);
      fetchInbox.mockResolvedValueOnce({
        items: [
          {
            id: 'c1',
            state: 'open',
            purpose: null,
            requestToMe: false,
            other: { id: 'u2', name: 'Riya Sharma', username: 'riya', avatarUrl: null, deleted: false },
            lastMessage: { body: 'See you Friday', mine: false, kind: 'text', at: new Date().toISOString() },
            unread: 3,
            lastMessageAt: new Date().toISOString(),
          },
        ],
        nextCursor: null,
      });
      await renderShell();
      expect(screen.getByRole('button', { name: 'Messages, 3 unread' })).toBeInTheDocument();

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Messages, 3 unread' }));
      });
      const panel = within(screen.getByRole('dialog', { name: 'Messages, 3 unread' }));
      const row = panel.getByRole('link', { name: /Riya Sharma/ });
      expect(row).toHaveAttribute('href', '/messages?c=c1');
      expect(row).toHaveTextContent('See you Friday');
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

    it('opens the empty state when there are no notifications', async () => {
      await renderShell();
      expect(bell()).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByRole('dialog', { name: 'Notifications' })).toBeNull();

      fireEvent.click(bell());

      expect(bell()).toHaveAttribute('aria-expanded', 'true');
      const panel = within(screen.getByRole('dialog', { name: 'Notifications' }));
      expect(await panel.findByText("You're all caught up")).toBeInTheDocument();
      expect(panel.getByRole('link', { name: 'Show all' })).toHaveAttribute(
        'href',
        '/notifications',
      );
      expect(panel.getByRole('link', { name: 'Notification settings' })).toHaveAttribute(
        'href',
        '/settings#notifications-alerts',
      );
      // The fake service is empty in this test, so no badge appears.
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
    expect(second.container.querySelector('header span.bg-primary svg')).not.toBeNull();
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
      expect(replace).toHaveBeenCalledWith('/login');
    });
  });

  it('does not add a page-level Back row on /messages, so the thread composer stays on screen', async () => {
    path = '/messages';
    await renderShell();
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
    path = '/feed';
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

  it('offers Post exactly once from the bar, on every page', async () => {
    for (const p of ['/feed', '/create', '/wallet', '/settings']) {
      path = p;
      const { unmount } = await renderShell();
      // One persistent "+ Post" beside the bell and the account pill, and no
      // second one anywhere on the bar.
      expect(screen.getAllByRole('link', { name: /Create (a )?post/i })).toHaveLength(1);
      expect(screen.getByRole('search', { name: 'Search I2HUB' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Messages' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Notifications' })).toBeInTheDocument();
      unmount();
    }
  });

  describe('for an organisation', () => {
    beforeEach(() => {
      orgProfile = null;
    });

    it('has no row of organisation buttons in the bar, no Post or balance, and the shared controls', async () => {
      path = '/org/dashboard';
      await renderShell(<AppShell variant="org" credits={5}>content</AppShell>);

      // The bar carries none of the old Feed / My page / Dashboard / Edit page buttons.
      const header = screen.getByRole('banner');
      for (const old of ['Feed', 'My page', 'Dashboard', 'Edit page']) {
        expect(within(header).queryByRole('link', { name: old })).toBeNull();
      }
      expect(screen.getByRole('link', { name: 'I2HUB home' })).toHaveAttribute('href', '/feed');
      expect(screen.queryByRole('link', { name: /Create (a )?post/i })).toBeNull();
      expect(screen.getByRole('search', { name: 'Search I2HUB' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Notifications' })).toBeInTheDocument();
      expect(screen.queryByText(/^Wallet:/)).toBeNull();
      expect(fetchCreditState).not.toHaveBeenCalled();
    });

    it('puts the organisation pages in the account menu, grouped, with Sign out last', async () => {
      path = '/org/dashboard';
      orgProfile = { kind: 'organization', slug: 'acme-labs', name: 'Acme Labs', logoUrl: null };
      await renderShell(<AppShell variant="org">content</AppShell>);
      await act(async () => {
        await Promise.resolve();
      });

      openMenu();
      const panel = menuPanel();
      expect(names(panel)).toEqual([
        'Organisation dashboard',
        'View organisation page',
        'Edit organisation page',
        'File requests',
        'Organisation settings',
      ]);
      expect(within(panel).getByRole('link', { name: 'Organisation dashboard' })).toHaveAttribute('href', '/org/dashboard');
      expect(within(panel).getByRole('link', { name: 'Organisation dashboard' })).toHaveAttribute('aria-current', 'page');
      expect(within(panel).getByRole('link', { name: 'View organisation page' })).toHaveAttribute('href', '/company/acme-labs');
      expect(within(panel).getByRole('link', { name: 'Edit organisation page' })).toHaveAttribute('href', '/org/profile-setup');
      expect(within(panel).getByRole('link', { name: 'Organisation settings' })).toHaveAttribute('href', '/org/settings/account');
      // One divider between the page group and settings (Sign out sits in its own section).
      expect(within(panel).getAllByRole('separator')).toHaveLength(1);
      expect(within(panel).queryByRole('link', { name: /team/i })).toBeNull();

      await act(async () => {
        fireEvent.click(within(panel).getByRole('button', { name: 'Sign out' }));
      });
      expect(replace).toHaveBeenCalledWith('/org/login');
    });

    it('marks Organisation settings on either settings page', async () => {
      path = '/org/settings/security';
      await renderShell(<AppShell variant="org">content</AppShell>);
      openMenu();
      expect(within(menuPanel()).getByRole('link', { name: 'Organisation settings' })).toHaveAttribute('aria-current', 'page');
    });

    it('names an institution as one', async () => {
      path = '/feed';
      orgProfile = { kind: 'institution', slug: 'greenfield-college', name: 'Greenfield', logoUrl: null };
      await renderShell(<AppShell variant="org">content</AppShell>);
      await act(async () => {
        await Promise.resolve();
      });
      openMenu();
      expect(within(menuPanel()).getByRole('link', { name: 'View institution page' })).toHaveAttribute(
        'href',
        '/institution/greenfield-college',
      );
    });
  });
});
