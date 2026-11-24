import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';

import type { NotificationItem } from '@/features/notification/api/notifications';

import AnnouncementBanner, { audienceLine, BANNER_DELAY_MS, resetAnnouncementBanner } from './AnnouncementBanner';

const push = jest.fn();
let pathname = '/feed';
jest.mock('next/navigation', () => ({
  usePathname: () => pathname,
  useRouter: () => ({ push }),
}));

const fetchUnreadAnnouncements = jest.fn();
const markNotificationRead = jest.fn();
jest.mock('@/features/notification/api/notifications', () => ({
  fetchUnreadAnnouncements: (...a: unknown[]) => fetchUnreadAnnouncements(...a),
  markNotificationRead: (...a: unknown[]) => markNotificationRead(...a),
}));

const fetchPostDetail = jest.fn();
jest.mock('@/features/feed/api/engagement', () => ({
  fetchPostDetail: (...a: unknown[]) => fetchPostDetail(...a),
}));

const note = (id: string, postId: string, audience: string[] = []): NotificationItem => ({
  id,
  type: 'college_announcement',
  title: 'Kaveri College posted an announcement',
  body: `Title ${postId}`,
  actorId: null,
  entityType: 'post',
  entityId: postId,
  isRead: false,
  createdAt: '2026-11-18T06:00:00.000Z',
  data: { audience },
});

const post = (id: string) => ({
  status: 'ready',
  post: {
    id,
    postType: 'announcement',
    accountType: 'institution',
    title: `Results ${id}`,
    excerpt: null,
    body: `Body of ${id}`,
    tags: null,
    publishedAt: '2026-11-18T06:00:00.000Z',
    author: { displayName: 'Kaveri College', avatarUrl: null, username: null, logoUrl: '/kaveri.png', verified: true },
    details: {},
    stats: { likes: 0, comments: 0, reshares: 0, liked: false, reshared: false },
    attachments: [{ id: 'a1', fileName: 'notice.png', contentType: 'image/png', sizeBytes: 10, clean: true }],
  },
});

async function open() {
  render(<AnnouncementBanner />);
  await act(async () => {
    jest.advanceTimersByTime(BANNER_DELAY_MS);
  });
}

beforeEach(() => {
  jest.useFakeTimers();
  resetAnnouncementBanner();
  window.sessionStorage.clear();
  pathname = '/feed';
  push.mockReset();
  fetchUnreadAnnouncements.mockReset();
  markNotificationRead.mockReset().mockResolvedValue(undefined);
  fetchPostDetail.mockReset().mockImplementation(async (id: string) => post(id));
});

afterEach(() => {
  jest.useRealTimers();
});

describe('AnnouncementBanner', () => {
  it('shows an unread announcement with its institution, audience and picture', async () => {
    fetchUnreadAnnouncements.mockResolvedValue([note('n1', 'p1', ['current_student', 'alumni'])]);
    await open();

    const banner = await screen.findByTestId('announcement-banner');
    expect(fetchUnreadAnnouncements).toHaveBeenCalledWith(3);
    expect(banner).toHaveAttribute('aria-modal', 'false');
    expect(screen.getByRole('heading', { name: 'Results p1' })).toBeInTheDocument();
    expect(screen.getByText('Kaveri College')).toBeInTheDocument();
    expect(screen.getByText(/For: Current student, Alumni/)).toBeInTheDocument();
    expect(screen.getByText('Body of p1')).toBeInTheDocument();
    expect(banner.querySelectorAll('img')).toHaveLength(2); // logo + the notice image
  });

  it('shows nothing when there is nothing unread (the server decides who it was for)', async () => {
    fetchUnreadAnnouncements.mockResolvedValue([]);
    await open();
    await act(async () => undefined);
    expect(screen.queryByTestId('announcement-banner')).toBeNull();
    expect(fetchPostDetail).not.toHaveBeenCalled();
  });

  it('dismiss marks it read on the server and closes', async () => {
    fetchUnreadAnnouncements.mockResolvedValue([note('n1', 'p1')]);
    await open();
    fireEvent.click(await screen.findByRole('button', { name: 'Dismiss' }));
    await waitFor(() => expect(screen.queryByTestId('announcement-banner')).toBeNull());
    expect(markNotificationRead).toHaveBeenCalledWith('n1');
    expect(push).not.toHaveBeenCalled();
  });

  it('View announcement marks it read and opens the post', async () => {
    fetchUnreadAnnouncements.mockResolvedValue([note('n1', 'p1')]);
    await open();
    fireEvent.click(await screen.findByRole('button', { name: 'View announcement' }));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/post/p1'));
    expect(markNotificationRead).toHaveBeenCalledWith('n1');
  });

  it('shows several one at a time, newest first, with a position', async () => {
    fetchUnreadAnnouncements.mockResolvedValue([note('n1', 'p1'), note('n2', 'p2')]);
    await open();
    expect(await screen.findByText(/1 of 2/)).toBeInTheDocument();
    expect(screen.getAllByTestId('announcement-banner')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByRole('heading', { name: 'Results p2' })).toBeInTheDocument();
    expect(screen.getByText(/2 of 2/)).toBeInTheDocument();
    expect(markNotificationRead).toHaveBeenCalledWith('n1');
  });

  it('checks once per page load, not on every navigation', async () => {
    fetchUnreadAnnouncements.mockResolvedValue([note('n1', 'p1')]);
    const first = render(<AnnouncementBanner />);
    await act(async () => {
      jest.advanceTimersByTime(BANNER_DELAY_MS);
    });
    await screen.findByTestId('announcement-banner');
    first.unmount();
    await open();
    expect(fetchUnreadAnnouncements).toHaveBeenCalledTimes(1);
  });

  it('does not offer again in this visit one it already showed', async () => {
    fetchUnreadAnnouncements.mockResolvedValue([note('n1', 'p1')]);
    const first = render(<AnnouncementBanner />);
    await act(async () => {
      jest.advanceTimersByTime(BANNER_DELAY_MS);
    });
    await screen.findByTestId('announcement-banner');
    first.unmount();
    resetAnnouncementBanner(); // a fresh page load in the same tab
    await open();
    await act(async () => undefined);
    expect(screen.queryByTestId('announcement-banner')).toBeNull();
  });

  it('stays quiet while a post is being written', async () => {
    pathname = '/create';
    fetchUnreadAnnouncements.mockResolvedValue([note('n1', 'p1')]);
    await open();
    expect(fetchUnreadAnnouncements).not.toHaveBeenCalled();
  });

  it('settles one whose post is gone without showing it', async () => {
    fetchUnreadAnnouncements.mockResolvedValue([note('n1', 'gone')]);
    fetchPostDetail.mockResolvedValue({ status: 'missing' });
    await open();
    await waitFor(() => expect(markNotificationRead).toHaveBeenCalledWith('n1'));
    expect(screen.queryByTestId('announcement-banner')).toBeNull();
  });

  it('describes the audience', () => {
    expect(audienceLine([])).toBe('For everyone confirmed with this institution');
    expect(audienceLine(['faculty'])).toBe('For: Faculty');
  });
});
