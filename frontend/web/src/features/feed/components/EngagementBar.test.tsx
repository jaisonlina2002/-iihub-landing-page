import { act, fireEvent, render, screen } from '@testing-library/react';

import EngagementBar from './EngagementBar';

const setLike = jest.fn();
const setReshare = jest.fn();
jest.mock('@/features/feed/api/engagement', () => ({
  NO_STATS: { likes: 0, comments: 0, reshares: 0, liked: false, reshared: false },
  setLike: (...a: unknown[]) => setLike(...a),
  setReshare: (...a: unknown[]) => setReshare(...a),
}));

const stats = (o = {}) => ({ likes: 2, comments: 3, reshares: 1, liked: false, reshared: false, ...o });

describe('EngagementBar: like, comment, reshare, share', () => {
  beforeEach(() => {
    setLike.mockReset();
    setReshare.mockReset();
  });

  it('shows the counts and links Review to the post', () => {
    render(<EngagementBar postId="p1" title="T" initial={stats()} />);
    expect(screen.getByRole('button', { name: 'Like, 2' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('link', { name: 'Review, 3' })).toHaveAttribute('href', '/post/p1#comments');
    expect(screen.getByRole('button', { name: 'Reshare, 1' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Share' })).toBeInTheDocument();
  });

  it('moves the like at once and keeps what the server answers', async () => {
    let resolve!: (v: unknown) => void;
    setLike.mockReturnValue(new Promise((r) => (resolve = r)));
    render(<EngagementBar postId="p1" title="T" initial={stats()} />);

    fireEvent.click(screen.getByRole('button', { name: 'Like, 2' }));
    expect(screen.getByRole('button', { name: 'Like, 3' })).toHaveAttribute('aria-pressed', 'true');
    expect(setLike).toHaveBeenCalledWith('p1', true);

    await act(async () => resolve(stats({ likes: 7, liked: true })));
    expect(screen.getByRole('button', { name: 'Like, 7' })).toBeInTheDocument();
  });

  it('unlikes when pressed again', async () => {
    setLike.mockResolvedValue(stats({ likes: 1, liked: false }));
    render(<EngagementBar postId="p1" title="T" initial={stats({ liked: true })} />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Like, 2' }));
    });
    expect(setLike).toHaveBeenCalledWith('p1', false);
    expect(screen.getByRole('button', { name: 'Like, 1' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('puts the number back and says so when the call fails', async () => {
    setReshare.mockRejectedValue(new Error('down'));
    render(<EngagementBar postId="p1" title="T" initial={stats()} />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Reshare, 1' }));
    });
    expect(screen.getByRole('button', { name: 'Reshare, 1' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('status')).toHaveTextContent('did not go through');
  });

  it('copies the link when the device has no share sheet', async () => {
    const writeText = jest.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText }, share: undefined });
    render(<EngagementBar postId="p1" title="T" initial={stats()} />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Share' }));
    });
    expect(writeText).toHaveBeenCalledWith(expect.stringMatching(/\/post\/p1$/));
    expect(screen.getByRole('status')).toHaveTextContent('Link copied');
  });

  it('uses a button, not a link, for Review on the detail page', () => {
    const onComment = jest.fn();
    render(<EngagementBar postId="p1" title="T" initial={stats()} onCommentClick={onComment} />);
    fireEvent.click(screen.getByRole('button', { name: 'Review, 3' }));
    expect(onComment).toHaveBeenCalled();
  });
});
