import type { NotificationItem } from '@/features/notification/api/notifications';

import { notificationHeadline, notificationPresentation } from './notification-config';

const item = (over: Partial<NotificationItem>): NotificationItem => ({
  id: 'n1',
  type: 'connection_accepted',
  title: 'Connection request accepted',
  body: null,
  actorId: 'u2',
  entityType: 'user',
  entityId: 'u2',
  isRead: false,
  createdAt: '2026-11-07T06:00:00.000Z',
  actor: { id: 'u2', fullName: 'Asha Rao', username: 'asha', avatarUrl: null },
  ...over,
});

describe('notification links', () => {
  it('send a person to their profile, and a request to My network where it is answered', () => {
    expect(notificationPresentation(item({})).href).toBe('/profile/asha');
    expect(notificationPresentation(item({ type: 'connection_declined' })).href).toBe('/profile/asha');
    expect(notificationPresentation(item({ type: 'connection_request' })).href).toBe('/network');
    // without the person's details it falls back to My network
    expect(notificationPresentation(item({ actor: null })).href).toBe('/network');
  });

  it('send posts to the post, and a review to its comments', () => {
    expect(notificationPresentation(item({ type: 'post_liked', entityType: 'post', entityId: 'p1' })).href).toBe('/post/p1');
    expect(notificationPresentation(item({ type: 'comment', entityType: 'post', entityId: 'p1' })).href).toBe('/post/p1#comment');
  });

  it('send the author of an application notification to the applicant profile, not the post', () => {
    expect(notificationPresentation(item({
      type: 'application_request',
      entityType: 'post',
      entityId: 'p1',
    })).href).toBe('/profile/asha');
    // The applicant's own receipt has no actor: it still opens the post.
    expect(notificationPresentation(item({
      type: 'application_request',
      entityType: 'post',
      entityId: 'p1',
      actor: null,
      actorId: null,
    })).href).toBe('/post/p1');
  });
});

describe('institution announcements', () => {
  it('are labelled Announcement and open the post, not a missing page', () => {
    const shown = notificationPresentation(
      item({ type: 'college_announcement', title: 'Kaveri College posted an announcement', actor: null, actorId: null, entityType: 'post', entityId: 'p9' }),
    );
    expect(shown.label).toBe('Announcement');
    expect(shown.href).toBe('/post/p9');
  });
});

describe('notificationHeadline', () => {
  it('says what the person did', () => {
    expect(notificationHeadline(item({}))).toEqual({ actorName: 'Asha Rao', text: 'accepted your connection request', quote: false });
  });

  it('uses the title when no person is behind it (an organisation post)', () => {
    expect(
      notificationHeadline(item({ type: 'post_published', title: 'Acme Labs shared a new post', actor: null, actorId: null })),
    ).toEqual({ actorName: null, text: 'Acme Labs shared a new post', quote: false });
  });
});
