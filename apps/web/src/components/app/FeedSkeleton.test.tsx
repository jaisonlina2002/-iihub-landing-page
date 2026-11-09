import { render, screen, within } from '@testing-library/react';

import FeedPageSkeleton, { PostCardSkeleton } from './FeedSkeleton';

describe('FeedPageSkeleton', () => {
  it('is one busy region with one spoken "Loading…", and every placeholder hidden from screen readers', () => {
    render(<FeedPageSkeleton />);

    const region = screen.getByRole('status');
    expect(region).toHaveAttribute('aria-busy', 'true');
    expect(within(region).getByText('Loading…')).toHaveClass('sr-only');
    expect(screen.getAllByTestId('post-skeleton')).toHaveLength(3);
    for (const card of screen.getAllByTestId('post-skeleton')) expect(card).toHaveAttribute('aria-hidden', 'true');
  });

  it('draws the page the way it will look: header bar, composer, filter pills and post cards', () => {
    const { container } = render(<FeedPageSkeleton />);
    expect(container.querySelectorAll('.animate-pulse').length).toBeGreaterThan(10);
    expect(screen.queryByRole('link')).toBeNull(); // nothing to click while it loads
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('PostCardSkeleton', () => {
  it('is a decorative card', () => {
    render(<PostCardSkeleton />);
    expect(screen.getByTestId('post-skeleton')).toHaveAttribute('aria-hidden', 'true');
  });
});
