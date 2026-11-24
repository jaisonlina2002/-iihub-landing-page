import { render, screen } from '@testing-library/react';
import AppShell from './AppShell';
import OrgShell from '@/features/organization/components/OrgShell';

let currentPath = '/feed';

jest.mock('next/navigation', () => ({
  usePathname: () => currentPath,
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn() }),
}));

jest.mock('../session/useMe', () => ({
  useMe: () => ({
    me: { username: 'testuser', avatarUrl: '', location: 'Chennai' },
    error: null,
  }),
}));

jest.mock('@/features/organization/api/orgProfile', () => ({
  signOutOrg: jest.fn(),
  getOrgProfile: () => Promise.resolve({ kind: 'organization', name: 'Acme', slug: 'acme' }),
}));

jest.mock('@/features/wallet/credits', () => ({
  fetchCreditState: () => Promise.resolve({ status: 'ready', summary: { balance: 10 } }),
}));

jest.mock('@/features/notification/api/notifications', () => ({
  fetchUnreadCount: () => Promise.resolve(0),
  fetchNotifications: () => Promise.resolve({ items: [] }),
  markNotificationRead: jest.fn(),
  markAllNotificationsRead: jest.fn(),
}));

jest.mock('@/features/notification/useNotificationsSocket', () => ({
  useNotificationsSocket: () => undefined,
}));

jest.mock('../../features/profile/components/ProfileDrawer', () => ({
  __esModule: true,
  default: () => null,
}));

jest.mock('../../features/profile/components/ProfileEditor', () => ({
  __esModule: true,
  default: () => null,
}));

describe('Back navigation audit across AppShell and OrgShell', () => {
  beforeEach(() => {
    currentPath = '/feed';
  });

  describe('Home pages do NOT render BackButton', () => {
    it('does not render BackButton on person home page (/feed)', () => {
      currentPath = '/feed';
      render(<AppShell>Feed Page Content</AppShell>);
      expect(screen.queryByRole('button', { name: 'Back' })).not.toBeInTheDocument();
    });

    it('does not render BackButton on org home page (/org/dashboard)', () => {
      currentPath = '/org/dashboard';
      render(<OrgShell>Dashboard Content</OrgShell>);
      expect(screen.queryByRole('button', { name: 'Back' })).not.toBeInTheDocument();
    });
  });

  describe('Every inner page under AppShell renders BackButton', () => {
    const personInnerPages = [
      '/post/p-123',
      '/profile/asharao',
      '/notifications',
      '/wallet',
      '/settings',
      '/applications',
      '/document-requests',
      '/search',
      '/network',
    ];

    test.each(personInnerPages)('renders BackButton on %s', (path) => {
      currentPath = path;
      const { unmount } = render(<AppShell>Page Content for {path}</AppShell>);

      const backButton = screen.getByRole('button', { name: 'Back' });
      expect(backButton).toBeInTheDocument();
      unmount();
    });
  });

  it('/create shows no page-level Back: the flow has its own Back (previous step) and Cancel', () => {
    currentPath = '/create';
    render(<AppShell>Create flow</AppShell>);
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
  });

  describe('Every inner page under OrgShell renders BackButton', () => {
    const orgInnerPages = [
      '/org/applications',
      '/org/courses',
      '/org/departments',
      '/org/people',
      '/org/posts',
      '/org/drafts',
      '/org/profile',
      '/org/settings/account',
      '/org/settings/security',
      '/org/team/invite',
      '/org/verification',
    ];

    test.each(orgInnerPages)('renders BackButton on %s', (path) => {
      currentPath = path;
      const { unmount } = render(<OrgShell>Org Content for {path}</OrgShell>);

      const backButton = screen.getByRole('button', { name: 'Back' });
      expect(backButton).toBeInTheDocument();
      unmount();
    });
  });
});
