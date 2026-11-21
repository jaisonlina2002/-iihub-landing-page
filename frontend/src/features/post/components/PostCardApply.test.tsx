import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import type { FeedPost } from '@/features/feed/api/feed';

// PostCard first: it loads lib/api/feed before engagement, as the app does.
// Loading OpeningApplyButton first hits the feed <-> engagement import loop.
import PostCard from './PostCard';
import OpeningApplyButton from './OpeningApplyButton';

const applyToPost = jest.fn();
jest.mock('@/features/feed/api/engagement', () => ({
  ...jest.requireActual('@/features/feed/api/engagement'),
  applyToPost: (...a: unknown[]) => applyToPost(...a),
}));

const base: FeedPost = {
  id: 'p1',
  postType: 'internship_opening',
  accountType: 'individual',
  title: 'UI/UX design intern',
  excerpt: 'Work on the core interfaces.',
  tags: ['ui'],
  publishedAt: '2026-10-30T10:00:00.000Z',
  author: { displayName: 'Asha Rao', avatarUrl: null, username: 'asha.rao' },
  details: { company: 'Acme', applyBy: '2026-12-12' },
  stats: { likes: 0, comments: 0, reshares: 0, liked: false, reshared: false },
} as unknown as FeedPost;

// The feed card no longer carries the one-click Apply (commit e613b7ea: the
// card's Apply tab replaced it); the post's own page keeps it through
// OpeningApplyButton, so the button is tested on its own here.
const card = (overrides: Partial<FeedPost> = {}) => {
  const post = { ...base, ...overrides };
  return render(
    <OpeningApplyButton
      postId={post.id}
      postType={post.postType}
      accountType={post.accountType}
      mine={post.mine}
      applied={post.applied}
    />,
  );
};

describe('PostCard: no one-click Apply in the card footer', () => {
  it('shows no Apply button on an opening in the feed', () => {
    render(<PostCard post={base} />);
    expect(screen.queryByRole('button', { name: 'Apply' })).toBeNull();
  });
});

describe('OpeningApplyButton: the Apply button of an opening', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    applyToPost.mockResolvedValue({ applied: true, alreadyApplied: false });
  });

  it('offers Apply on an internship opening, and on a job opening', () => {
    card();
    expect(screen.getByRole('button', { name: 'Apply' })).toBeInTheDocument();
    card({ postType: 'job_opening' });
    expect(screen.getAllByRole('button', { name: 'Apply' })).toHaveLength(2);
  });

  it('offers no Apply on a post that is not an opening', () => {
    card({ postType: 'ug_stem_project', details: {} });
    expect(screen.queryByRole('button', { name: 'Apply' })).toBeNull();
  });

  it('offers no Apply on your own opening', () => {
    card({ mine: true });
    expect(screen.queryByRole('button', { name: 'Apply' })).toBeNull();
  });

  it('sends the application once, tells the applicant and dims the button', async () => {
    card();
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));

    await waitFor(() => expect(applyToPost).toHaveBeenCalledWith('p1'));
    await screen.findByText('Application request sent');

    // Dimmed and asking for nothing more: a second click is not sent.
    const button = screen.getByRole('button', { name: 'Applied' });
    expect(button.className).toMatch(/opacity-60/);
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(applyToPost).toHaveBeenCalledTimes(1);
  });

  it('starts dimmed when the server already knows the application', () => {
    card({ applied: true });
    const button = screen.getByRole('button', { name: 'Applied' });
    expect(button.className).toMatch(/opacity-60/);
    expect(button).toBeDisabled();
  });

  it('says so when the request did not go through', async () => {
    applyToPost.mockRejectedValue(new Error('down'));
    card();
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    await screen.findByText('That did not go through. Try again.');
    expect(screen.getByRole('button', { name: 'Apply' })).not.toBeDisabled();
  });
});
