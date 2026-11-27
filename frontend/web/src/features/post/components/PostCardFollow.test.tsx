import { act, render, screen } from '@testing-library/react';

import type { FeedAuthorProfile, FeedPost } from '@/features/feed/api/feed';
import PostCard from './PostCard';

const fetchPostFollowStatus = jest.fn();
const fetchRelationshipStatus = jest.fn();
const fetchCanMessage = jest.fn();
jest.mock('@/features/messaging/api/messaging', () => ({
  ...jest.requireActual('@/features/messaging/api/messaging'),
  fetchCanMessage: (...a: unknown[]) => fetchCanMessage(...a),
}));
jest.mock('@/features/relationship/api/network', () => ({
  ...jest.requireActual('@/features/relationship/api/network'),
  fetchPostFollowStatus: (...a: unknown[]) => fetchPostFollowStatus(...a),
  fetchRelationshipStatus: (...a: unknown[]) => fetchRelationshipStatus(...a),
}));

const base = {
  id: 'p1',
  postType: 'hackathon',
  accountType: 'organization',
  title: 'AgriTech Sprint',
  excerpt: 'A 24-hour build sprint.',
  tags: [],
  publishedAt: '2026-11-20T10:00:00.000Z',
  author: { displayName: 'Acme Labs', avatarUrl: null, username: null, logoUrl: null, verified: true },
  details: {},
  stats: { likes: 0, comments: 0, reshares: 0, liked: false, reshared: false },
} as unknown as FeedPost;

async function card(over: Partial<FeedPost>) {
  render(<PostCard post={{ ...base, ...over }} />);
  await act(async () => undefined);
}

describe('PostCard: Follow from the post', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    fetchPostFollowStatus.mockResolvedValue({ canFollow: true, following: false });
    fetchCanMessage.mockResolvedValue({ mode: 'open', conversationId: null, state: null, replyWindow: null });
  });

  it('offers a compact Follow on an organisation’s post, asking by post id (the feed carries no org id)', async () => {
    await card({});
    expect(fetchPostFollowStatus).toHaveBeenCalledWith('p1');
    const follow = screen.getByRole('button', { name: 'Follow' });
    // Compact on cards (32px tap target), next to the header badges.
    expect(follow.className).toMatch(/min-h-\[32px\]/);
  });

  it('offers no Follow on a person’s post, or on the reader’s own post', async () => {
    await card({ accountType: 'individual' });
    expect(screen.queryByRole('button', { name: 'Follow' })).toBeNull();
    expect(fetchPostFollowStatus).not.toHaveBeenCalled();
  });

  it('offers Connect on another person’s post, never Follow', async () => {
    fetchRelationshipStatus.mockResolvedValue({ state: 'none', id: null, retryAfter: null });
    await card({
      accountType: 'individual',
      author: {
        displayName: 'Aakash S',
        avatarUrl: null,
        username: 'aakash.s',
        logoUrl: null,
        verified: false,
        profile: { id: 'u2' } as FeedAuthorProfile,
      },
    });
    expect(screen.getByRole('button', { name: 'Connect' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Follow' })).toBeNull();
    expect(fetchRelationshipStatus).toHaveBeenCalledWith('u2');
  });

  it('shows Connected on a person’s post once connected', async () => {
    fetchRelationshipStatus.mockResolvedValue({ state: 'connected', id: 'c1' });
    await card({
      accountType: 'individual',
      author: {
        displayName: 'Aakash S',
        avatarUrl: null,
        username: 'aakash.s',
        logoUrl: null,
        verified: false,
        profile: { id: 'u2' } as FeedAuthorProfile,
      },
    });
    expect(screen.getByText('Connected')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Follow' })).toBeNull();
    const message = await screen.findByTestId('message-button');
    expect(message).toHaveAttribute('aria-label', 'Message Aakash S');
    const connected = screen.getByRole('button', { name: /Connected/ });
    // The message icon sits immediately before the connection control.
    expect(message.compareDocumentPosition(connected) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(fetchCanMessage).toHaveBeenCalledWith('u2');
  });

  it('offers no post-card Message icon while the reader is not connected', async () => {
    fetchRelationshipStatus.mockResolvedValue({ state: 'none' });
    await card({
      accountType: 'individual',
      author: {
        displayName: 'Aakash S',
        avatarUrl: null,
        username: 'aakash.s',
        logoUrl: null,
        verified: false,
        profile: { id: 'u2' } as FeedAuthorProfile,
      },
    });
    expect(await screen.findByRole('button', { name: 'Connect' })).toBeInTheDocument();
    expect(screen.queryByTestId('message-button')).toBeNull();
    expect(fetchCanMessage).not.toHaveBeenCalled();
  });

  it('offers Follow, not Connect, on another organisation’s post', async () => {
    await card({});
    expect(screen.getByRole('button', { name: 'Follow' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Connect' })).toBeNull();
    expect(fetchRelationshipStatus).not.toHaveBeenCalled();
  });

  it('offers no Follow on my own organisation’s post', async () => {
    await card({ mine: true });
    expect(screen.queryByRole('button', { name: 'Follow' })).toBeNull();
    expect(fetchPostFollowStatus).not.toHaveBeenCalled();
  });
});
