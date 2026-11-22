import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { PageOpenings, PageRecentPosts } from './PagePosts';
import { fetchPagePosts, type FeedPost } from '@/features/feed/api/feed';

jest.mock('@/features/feed/api/feed', () => ({ fetchPagePosts: jest.fn() }));
const fetchMock = fetchPagePosts as jest.Mock;

const post = (id: string, postType: string, title: string): FeedPost => ({
  id,
  postType,
  accountType: 'organization',
  title,
  excerpt: `About ${title}`,
  tags: [],
  publishedAt: '2026-11-10T10:00:00.000Z',
  author: { displayName: 'Acme Labs', avatarUrl: null, username: null, logoUrl: null, verified: true },
  details: {},
  stats: { likes: 0, comments: 0, reshares: 0, liked: false, reshared: false },
});
const ready = (posts: FeedPost[], nextCursor: string | null = null) => ({ status: 'ready', page: { posts, nextCursor } });

beforeEach(() => fetchMock.mockReset());

describe('Recent posts on a page (real posts)', () => {
  it("lists the page's real posts, each linking to the post", async () => {
    fetchMock.mockResolvedValue(ready([post('p1', 'hackathon', 'Build weekend')]));
    render(<PageRecentPosts kind="organization" slug="acme-labs" name="Acme Labs" />);

    expect(await screen.findByRole('heading', { name: 'Recent posts' })).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: /Build weekend/ })).toHaveAttribute('href', '/post/p1');
    expect(fetchMock).toHaveBeenCalledWith('organization', 'acme-labs', { cursor: null, openings: false, limit: 10 });
  });

  it('draws nothing until there is a post', async () => {
    fetchMock.mockResolvedValue(ready([]));
    const { container } = render(<PageRecentPosts kind="organization" slug="acme-labs" name="Acme Labs" />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });

  it('pages with "Show more"', async () => {
    fetchMock
      .mockResolvedValueOnce(ready([post('p1', 'hackathon', 'First')], 'c1'))
      .mockResolvedValueOnce(ready([post('p2', 'hackathon', 'Second')]));
    render(<PageRecentPosts kind="organization" slug="acme-labs" name="Acme Labs" />);

    fireEvent.click(await screen.findByRole('button', { name: 'Show more' }));
    expect(await screen.findByRole('link', { name: /Second/ })).toBeInTheDocument();
    expect(fetchMock).toHaveBeenLastCalledWith('organization', 'acme-labs', { cursor: 'c1', openings: false, limit: 10 });
  });
});

describe('Openings on a page (real posts people apply to)', () => {
  it('asks only for openings and sends visitors to apply on the post', async () => {
    fetchMock.mockResolvedValue(ready([post('j1', 'job_opening', 'Firmware engineer')]));
    render(<PageOpenings kind="organization" slug="acme-labs" manage={false} />);

    expect(await screen.findByRole('heading', { name: 'Firmware engineer' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'View and apply' })).toHaveAttribute('href', '/post/j1');
    expect(screen.queryByRole('link', { name: 'Post an opening' })).toBeNull();
    expect(fetchMock).toHaveBeenCalledWith('organization', 'acme-labs', { cursor: null, openings: true, limit: 10 });
  });

  it('gives the admin one way to post an opening, through the real composer', async () => {
    fetchMock.mockResolvedValue(ready([]));
    render(<PageOpenings kind="organization" slug="acme-labs" manage />);

    expect(await screen.findByText('No openings yet')).toBeInTheDocument();
    const links = screen.getAllByRole('link', { name: 'Post an opening' });
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAttribute('href', '/create');
  });

  it('asks a signed-out visitor to sign in', async () => {
    fetchMock.mockResolvedValue({ status: 'expired' });
    render(<PageOpenings kind="organization" slug="acme-labs" manage={false} />);
    expect(await screen.findByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login');
  });

  it('offers a retry when loading fails', async () => {
    fetchMock.mockResolvedValueOnce({ status: 'unreachable', message: 'down' }).mockResolvedValueOnce(ready([]));
    render(<PageOpenings kind="organization" slug="acme-labs" manage={false} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('No openings yet')).toBeInTheDocument();
  });
});
