import { fireEvent, render, screen } from '@testing-library/react';

import type { PostRecord } from '@/features/post/api';

import DraftList from './DraftList';

const draft = (overrides: Partial<PostRecord> = {}): PostRecord => ({
  id: 'd1',
  accountType: 'individual',
  postType: 'hackathon',
  status: 'draft',
  title: 'Smart Mobility Challenge',
  body: 'Build something that moves.',
  details: { tags: ['ev', 'iot'] },
  version: 1,
  publishedAt: null,
  createdAt: '2026-10-29T10:00:00.000Z',
  updatedAt: '2026-10-29T10:00:00.000Z',
  ...overrides,
});

describe('DraftList', () => {
  it('shows draft-card skeletons, then an empty state with a way to start', () => {
    const { rerender } = render(<DraftList name="asha" drafts={null} onRemove={jest.fn()} />);
    const region = screen.getByTestId('drafts-skeleton');
    expect(region).toHaveAttribute('aria-busy', 'true');
    expect(region).toHaveTextContent('Loading your drafts');

    rerender(<DraftList name="asha" drafts={[]} onRemove={jest.fn()} />);
    expect(screen.getByText('Nothing in your feed yet')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Start a post' })).toHaveAttribute('href', '/create');
  });

  it('lists a saved draft with its type, tags, and a Resume link to that draft', () => {
    render(<DraftList name="asha" drafts={[draft()]} onRemove={jest.fn()} />);

    expect(screen.getByText('Smart Mobility Challenge')).toBeInTheDocument();
    expect(screen.getByText('Hackathon')).toBeInTheDocument();
    expect(screen.getByText('Draft')).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Tags' })).toHaveTextContent('#ev');
    expect(screen.getByRole('link', { name: 'Resume' })).toHaveAttribute('href', '/create?draft=d1');
  });

  it('shows tags saved as the create page writes them (one comma-joined string) without crashing', () => {
    render(<DraftList name="asha" drafts={[draft({ details: { tags: 'robotics, iot' } })]} onRemove={jest.fn()} />);

    const tags = screen.getByRole('list', { name: 'Tags' });
    expect(tags).toHaveTextContent('#robotics');
    expect(tags).toHaveTextContent('#iot');
  });

  it('never breaks on a tags value it does not understand', () => {
    const odd = { tags: { a: 1 } } as unknown as PostRecord['details'];
    render(<DraftList name="asha" drafts={[draft({ details: odd }), draft({ id: 'd2', details: { tags: '' } })]} onRemove={jest.fn()} />);

    expect(screen.queryByRole('list', { name: 'Tags' })).not.toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Resume' })).toHaveLength(2);
  });

  it('hands Delete to the caller, and calls an untitled draft that', () => {
    const onRemove = jest.fn();
    render(<DraftList name="asha" drafts={[draft({ title: null, body: null, details: {} })]} onRemove={onRemove} />);

    expect(screen.getByText('Untitled draft')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(onRemove).toHaveBeenCalledWith('d1');
  });

  it('filters by domain', () => {
    render(
      <DraftList
        name="asha"
        drafts={[draft(), draft({ id: 'd2', postType: 'thesis', title: 'A thesis' })]}
        onRemove={jest.fn()}
      />,
    );
    expect(screen.getAllByRole('article')).toHaveLength(2);

    fireEvent.click(screen.getByRole('button', { name: 'Academic and Research' }));
    expect(screen.getAllByRole('article')).toHaveLength(1);
    expect(screen.getByText('A thesis')).toBeInTheDocument();
  });

  it('shows why the drafts could not be loaded', () => {
    render(<DraftList name="asha" drafts={[]} error="Your session has ended. Sign in again." onRemove={jest.fn()} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Your session has ended');
  });

  it('keeps loading and failure apart, and hands the error to a retry', () => {
    const onRetry = jest.fn();
    render(
      <DraftList
        name="asha"
        drafts={null}
        error="We could not reach the server. Check your connection and try again."
        onRemove={jest.fn()}
        onRetry={onRetry}
      />,
    );
    // The alert says what happened; a Loading line would contradict it.
    expect(screen.queryByTestId('drafts-skeleton')).not.toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('We could not reach the server');

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('offers Load more while drafts remain, shows progress while loading, then hides', () => {
    const onLoadMore = jest.fn();
    const { rerender } = render(
      <DraftList name="asha" drafts={[draft()]} total={3} onRemove={jest.fn()} onLoadMore={onLoadMore} />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Load more (2 more)' }));
    expect(onLoadMore).toHaveBeenCalledTimes(1);

    rerender(
      <DraftList name="asha" drafts={[draft()]} total={3} loadingMore onRemove={jest.fn()} onLoadMore={onLoadMore} />,
    );
    expect(screen.getByRole('button', { name: 'Loading…' })).toBeDisabled();

    rerender(
      <DraftList name="asha" drafts={[draft()]} total={1} onRemove={jest.fn()} onLoadMore={onLoadMore} />,
    );
    expect(screen.queryByRole('button', { name: /Load more/ })).not.toBeInTheDocument();
  });

  it('shows the time of the last edit, not only the date', () => {
    render(
      <DraftList name="asha" drafts={[draft({ updatedAt: '2026-10-29T15:42:00.000Z' })]} onRemove={jest.fn()} />,
    );
    const time = document.querySelector('time');
    expect(time).toHaveAttribute('dateTime', '2026-10-29T15:42:00.000Z');
    // A clock time (HH:MM) next to the date — locale-agnostic assertion.
    expect(time?.textContent).toMatch(/\d{1,2}[:.]\d{2}/);
  });
});
