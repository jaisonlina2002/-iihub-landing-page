import { fireEvent, render, screen } from '@testing-library/react';

import OrgFeedRedirect from './page';
import OrgOwnPosts from '@/components/org/OrgOwnPosts';
import type { FeedPost } from '@/lib/api/feed';

/**
 * Organisations now use the shared home feed (/feed). The old /org/feed
 * address forwards there, and the organisation's own posts live on as the
 * "Our posts" tab (OrgOwnPosts): keyset cursor, no total, every state honest.
 */

const replace = jest.fn();
jest.mock('next/navigation', () => ({
  usePathname: () => '/org/feed',
  useRouter: () => ({ push: jest.fn(), replace }),
}));

interface OwnValues {
  posts: FeedPost[] | null;
  status: string;
  message?: string;
  nextCursor: string | null;
  loadingMore: boolean;
  retry: jest.Mock;
  loadMore: jest.Mock;
}

const ownState: OwnValues = {
  posts: null,
  status: 'loading',
  nextCursor: null,
  loadingMore: false,
  retry: jest.fn(),
  loadMore: jest.fn(),
};
jest.mock('@/lib/posts/useMyFeed', () => ({ useMyFeed: () => ownState }));

const ownPost: FeedPost = {
  id: 'p1',
  postType: 'hackathon',
  accountType: 'organization',
  title: 'Our hackathon',
  excerpt: 'A 24-hour build.',
  tags: ['ev'],
  publishedAt: '2026-10-30T10:00:00.000Z',
  author: { displayName: 'Acme Labs', avatarUrl: null, username: null, logoUrl: 'https://cdn.test/acme.png', verified: true },
  details: {},
  stats: { likes: 0, comments: 0, reshares: 0, liked: false, reshared: false },
};

const show = (state: Partial<OwnValues>) => {
  Object.assign(ownState, { posts: null, status: 'loading', message: undefined, nextCursor: null, loadingMore: false, retry: jest.fn(), loadMore: jest.fn() }, state);
  const onOpen = jest.fn();
  render(<OrgOwnPosts fresh={{}} onOpen={onOpen} />);
  return { onOpen };
};

describe('/org/feed', () => {
  it('forwards to the shared home feed', () => {
    render(<OrgFeedRedirect />);
    expect(replace).toHaveBeenCalledWith('/feed');
    expect(screen.getByText('Opening your feed…')).toBeInTheDocument();
  });
});

describe('Our posts (OrgOwnPosts)', () => {
  it('shows a skeleton, not an empty feed, while loading', () => {
    show({});
    expect(screen.getByTestId('org-feed-loading')).toBeInTheDocument();
    expect(screen.queryByTestId('org-feed-empty')).toBeNull();
  });

  it('lists the account’s own posts with a cursor load-more and no total line', () => {
    show({ posts: [ownPost], status: 'ready', nextCursor: 'c1' });
    expect(screen.getByText('Our hackathon')).toBeInTheDocument();
    expect(screen.getByText('1 post')).toBeInTheDocument();
    expect(screen.queryByText(/ of /)).toBeNull();
    fireEvent.click(screen.getByTestId('org-feed-load-more'));
    expect(ownState.loadMore).toHaveBeenCalled();
  });

  it('marks the end when the cursor runs out', () => {
    show({ posts: [ownPost], status: 'ready', nextCursor: null });
    expect(screen.getByTestId('org-feed-end')).toHaveTextContent('You are all caught up');
    expect(screen.queryByTestId('org-feed-load-more')).toBeNull();
  });

  it('says what an empty own feed means and offers to create a post', () => {
    show({ posts: [], status: 'ready' });
    expect(screen.getByTestId('org-feed-empty')).toHaveTextContent('Nothing published yet');
    expect(screen.getByRole('link', { name: 'Create a post' })).toHaveAttribute('href', '/create');
  });

  it('offers the organisation sign-in when the session has ended', () => {
    show({ status: 'expired' });
    expect(screen.getByRole('alert')).toHaveTextContent('Your session has ended.');
    expect(screen.getByRole('link', { name: 'Sign in again' })).toHaveAttribute('href', '/org/login');
  });

  it('retries after a failure, naming the server’s reason', () => {
    show({ status: 'error', message: 'Server busy' });
    expect(screen.getByRole('alert')).toHaveTextContent('Server busy');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(ownState.retry).toHaveBeenCalled();
  });

  it('never renders a page it cannot parse', () => {
    show({ status: 'unknown' });
    expect(screen.getByRole('alert')).toHaveTextContent('shape this screen does not understand');
  });
});
