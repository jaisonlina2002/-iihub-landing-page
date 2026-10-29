import { fireEvent, render, screen } from '@testing-library/react';

import type { PostRecord } from '@/lib/posts/api';

import FeedList from './FeedList';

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

describe('FeedList', () => {
  it('shows a loading line, then an empty state with a way to start', () => {
    const { rerender } = render(<FeedList name="asha" drafts={null} onRemove={jest.fn()} />);
    expect(screen.getByText('Loading…')).toBeInTheDocument();

    rerender(<FeedList name="asha" drafts={[]} onRemove={jest.fn()} />);
    expect(screen.getByText('Nothing in your feed yet')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Start a post' })).toHaveAttribute('href', '/create');
  });

  it('lists a saved draft with its type, tags, and a Resume link to that draft', () => {
    render(<FeedList name="asha" drafts={[draft()]} onRemove={jest.fn()} />);

    expect(screen.getByText('Smart Mobility Challenge')).toBeInTheDocument();
    expect(screen.getByText('Hackathon')).toBeInTheDocument();
    expect(screen.getByText('Draft')).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Tags' })).toHaveTextContent('#ev');
    expect(screen.getByRole('link', { name: 'Resume' })).toHaveAttribute('href', '/create?draft=d1');
  });

  it('hands Delete to the caller, and calls an untitled draft that', () => {
    const onRemove = jest.fn();
    render(<FeedList name="asha" drafts={[draft({ title: null, body: null, details: {} })]} onRemove={onRemove} />);

    expect(screen.getByText('Untitled draft')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(onRemove).toHaveBeenCalledWith('d1');
  });

  it('filters by domain', () => {
    render(
      <FeedList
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
    render(<FeedList name="asha" drafts={[]} error="Your session has ended. Sign in again." onRemove={jest.fn()} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Your session has ended');
  });
});
