import { render, screen } from '@testing-library/react';

import type { FeedPost } from '@/features/feed/api/feed';
import PostCardTabs from './PostCardTabs';

// A local mock avoids the feed <-> engagement import loop that requireActual hits.
jest.mock('@/features/feed/api/engagement', () => ({
  COMMENT_MAX: 2000,
  addComment: jest.fn(),
  addReply: jest.fn(),
  applyWithDetails: jest.fn(),
  deleteComment: jest.fn(),
  fetchComments: jest.fn().mockResolvedValue([]),
  fetchReplies: jest.fn().mockResolvedValue({ replies: [] }),
}));

const post = (details: Record<string, string>): FeedPost =>
  ({
    id: 'p1',
    postType: 'job_opening',
    accountType: 'organization',
    title: 'Junior Robotics Engineer',
    excerpt: 'Build arms.',
    tags: [],
    publishedAt: '2026-11-10T10:00:00.000Z',
    author: { displayName: 'Acme', avatarUrl: null, username: null, logoUrl: null, verified: false },
    details,
    stats: { likes: 0, comments: 0, reshares: 0, liked: false, reshared: false },
  }) as unknown as FeedPost;

describe('PostCardTabs: Apply tab on openings', () => {
  it('offers Apply next to Public Reviews when the author left the application box empty', () => {
    render(<PostCardTabs post={post({ company: 'Acme' })} />);
    expect(screen.getByRole('tab', { name: /Apply/ })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Public Reviews/ })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Share & Promote/ })).toBeInTheDocument();
  });

  it('hides Apply when the author supplied an application link or email', () => {
    render(<PostCardTabs post={post({ company: 'Acme', applyLink: 'https://careers.example/apply' })} />);
    expect(screen.queryByRole('tab', { name: /Apply/ })).toBeNull();
    expect(screen.getByRole('tab', { name: /Public Reviews/ })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Share & Promote/ })).toBeInTheDocument();
  });
});
