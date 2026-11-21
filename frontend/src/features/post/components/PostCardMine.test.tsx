import { fireEvent, render, screen } from '@testing-library/react';

import PostCard from './PostCard';
import type { FeedPost } from '@/features/feed/api/feed';

// The owner panel fetches its own data; this test only cares which variant
// the drawer gets. ./ProfilePanel renders either variant per its props.
jest.mock('../../profile/components/ProfilePanel', () => {
  function ProfilePanelMock(props: { user?: unknown }) {
    return <div data-testid={props.user ? 'other-panel' : 'owner-panel'} />;
  }
  return ProfilePanelMock;
});

const cardWithMine = (mine: boolean | undefined): FeedPost =>
  ({
    id: '1',
    postType: 'ug_stem_project',
    accountType: 'individual',
    title: 'Solar pump controller',
    excerpt: 'Kickstarter-level summary',
    tags: ['agriculture'],
    publishedAt: '2026-10-01T00:00:00.000Z',
    author: {
      displayName: 'Asha Rao',
      avatarUrl: null,
      profile: null,
    },
    details: { institution: 'IIT Patna' },
    attachmentCount: 0,
    stats: { likes: 0, comments: 0, reshares: 0, liked: false, reshared: false },
    mine,
  } as unknown as FeedPost);

describe('author drawer on one\'s own post', () => {
  it('opens the owner profile panel when the post is mine', () => {
    render(<PostCard post={cardWithMine(true)} viewerName="Asha Rao" />);
    fireEvent.click(screen.getByRole('button', { name: /About Asha Rao/i }));
    expect(screen.getByTestId('owner-panel')).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: "Asha Rao's profile" })).toBeNull();
  });

  it('opens the other-profile drawer when the post is not mine', () => {
    render(<PostCard post={cardWithMine(false)} viewerName="Asha Rao" />);
    fireEvent.click(screen.getByRole('button', { name: /About Asha Rao/i }));
    expect(screen.queryByTestId('owner-panel')).toBeNull();
    expect(screen.getByTestId('other-panel')).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: "Asha Rao's profile" })).toBeInTheDocument();
  });

  it('opens the same drawer from the author name, instead of a link to the profile page', () => {
    render(<PostCard post={cardWithMine(false)} viewerName="Asha Rao" />);
    // The profile belongs beside the feed, not in the middle of it.
    expect(screen.queryByRole('link', { name: 'Asha Rao' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Asha Rao' }));
    expect(screen.getByTestId('other-panel')).toBeInTheDocument();
  });
});
