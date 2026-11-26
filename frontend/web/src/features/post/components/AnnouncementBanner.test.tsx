import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import type { NotificationItem } from '@/features/notification/api/notifications';

import AnnouncementBanner, { audienceLine, BANNER_LIMIT, SLIDE_INTERVAL_MS } from './AnnouncementBanner';

const push = jest.fn();
jest.mock('next/navigation', () => ({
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
    attachments: [],
  },
});

let reducedMotion = false;

beforeEach(() => {
  reducedMotion = false;
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: (query: string) => ({ matches: reducedMotion && query.includes('reduce'), media: query }),
  });
  push.mockReset();
  fetchUnreadAnnouncements.mockReset();
  markNotificationRead.mockReset().mockResolvedValue(undefined);
  fetchPostDetail.mockReset().mockImplementation(async (id: string) => post(id));
});

afterEach(() => {
  jest.useRealTimers();
});

const banner = () => screen.findByTestId('announcement-banner');

describe('AnnouncementBanner (feed slider)', () => {
  it('shows an unread announcement with its institution, title, text and audience', async () => {
    fetchUnreadAnnouncements.mockResolvedValue([note('n1', 'p1', ['current_student'])]);
    render(<AnnouncementBanner />);

    const region = await banner();
    expect(fetchUnreadAnnouncements).toHaveBeenCalledWith(BANNER_LIMIT);
    expect(region).toHaveAttribute('aria-roledescription', 'carousel');
    expect(within(region).getByText('Kaveri College')).toBeInTheDocument();
    expect(within(region).getByRole('heading', { name: 'Results p1' })).toBeInTheDocument();
    expect(within(region).getByText('Body of p1')).toBeInTheDocument();
    expect(within(region).getByText(/For: /)).toBeInTheDocument();
    // One slide: no dots or arrows.
    expect(screen.queryByRole('button', { name: 'Next announcement' })).toBeNull();
  });

  it('draws nothing when there is no unread announcement, or the call fails', async () => {
    fetchUnreadAnnouncements.mockResolvedValue([]);
    const { container, unmount } = render(<AnnouncementBanner />);
    await waitFor(() => expect(fetchUnreadAnnouncements).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
    unmount();

    fetchUnreadAnnouncements.mockRejectedValue(new Error('offline'));
    const second = render(<AnnouncementBanner />);
    await waitFor(() => expect(fetchUnreadAnnouncements).toHaveBeenCalledTimes(2));
    expect(second.container).toBeEmptyDOMElement();
  });

  it('closing a slide marks it read and removes it; the banner goes when none are left', async () => {
    fetchUnreadAnnouncements.mockResolvedValue([note('n1', 'p1')]);
    render(<AnnouncementBanner />);
    await banner();

    fireEvent.click(screen.getByRole('button', { name: 'Close this announcement' }));
    await waitFor(() => expect(screen.queryByTestId('announcement-banner')).toBeNull());
    expect(markNotificationRead).toHaveBeenCalledWith('n1');
    expect(push).not.toHaveBeenCalled();
  });

  it('View announcement marks it read and opens the post', async () => {
    fetchUnreadAnnouncements.mockResolvedValue([note('n1', 'p1')]);
    render(<AnnouncementBanner />);
    await banner();

    fireEvent.click(screen.getByRole('button', { name: /View announcement/ }));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/post/p1'));
    expect(markNotificationRead).toHaveBeenCalledWith('n1');
  });

  it('pages through several with arrows and dots, and closing one keeps the rest', async () => {
    fetchUnreadAnnouncements.mockResolvedValue([note('n1', 'p1'), note('n2', 'p2'), note('n3', 'p3')]);
    render(<AnnouncementBanner />);
    await banner();
    expect(screen.getByRole('group', { name: '1 of 3' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Next announcement' }));
    expect(screen.getByRole('heading', { name: 'Results p2' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Previous announcement' }));
    expect(screen.getByRole('heading', { name: 'Results p1' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Show announcement 3 of 3' }));
    expect(screen.getByRole('heading', { name: 'Results p3' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Close this announcement' }));
    await waitFor(() => expect(screen.getByRole('group', { name: '2 of 2' })).toBeInTheDocument());
    expect(screen.getByRole('heading', { name: 'Results p2' })).toBeInTheDocument();
    expect(markNotificationRead).toHaveBeenCalledWith('n3');
  });

  it('slides on its own, and stops while the pointer is on it', async () => {
    jest.useFakeTimers();
    fetchUnreadAnnouncements.mockResolvedValue([note('n1', 'p1'), note('n2', 'p2')]);
    render(<AnnouncementBanner />);
    const region = await banner();

    act(() => {
      jest.advanceTimersByTime(SLIDE_INTERVAL_MS);
    });
    expect(screen.getByRole('heading', { name: 'Results p2' })).toBeInTheDocument();

    fireEvent.mouseEnter(region);
    act(() => {
      jest.advanceTimersByTime(SLIDE_INTERVAL_MS * 2);
    });
    expect(screen.getByRole('heading', { name: 'Results p2' })).toBeInTheDocument();
  });

  it('never moves by itself for people who ask for reduced motion', async () => {
    reducedMotion = true;
    jest.useFakeTimers();
    fetchUnreadAnnouncements.mockResolvedValue([note('n1', 'p1'), note('n2', 'p2')]);
    render(<AnnouncementBanner />);
    await banner();

    act(() => {
      jest.advanceTimersByTime(SLIDE_INTERVAL_MS * 3);
    });
    expect(screen.getByRole('heading', { name: 'Results p1' })).toBeInTheDocument();
  });

  it('settles an announcement whose post was deleted, without showing it', async () => {
    fetchUnreadAnnouncements.mockResolvedValue([note('n1', 'gone'), note('n2', 'p2')]);
    fetchPostDetail.mockImplementation(async (id: string) => (id === 'gone' ? { status: 'missing' } : post(id)));
    render(<AnnouncementBanner />);
    await banner();

    expect(screen.getByRole('heading', { name: 'Results p2' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Next announcement' })).toBeNull();
    expect(markNotificationRead).toHaveBeenCalledWith('n1');
  });
});

describe('audienceLine', () => {
  it('names the groups, or says everyone', () => {
    expect(audienceLine([])).toBe('For everyone confirmed with this institution');
    expect(audienceLine(undefined)).toBe('For everyone confirmed with this institution');
    expect(audienceLine(['current_student'])).toMatch(/^For: /);
  });
});
