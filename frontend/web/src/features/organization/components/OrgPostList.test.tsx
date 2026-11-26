import { fireEvent, render, screen, within } from '@testing-library/react';
import OrgPostList, { PAGE_SIZE } from './OrgPostList';
import { PostsError, listDrafts, listPublished, type PostRecord, type PublishedPostRecord } from '@/features/post/api';

let path = '/org/posts';
jest.mock('next/navigation', () => ({
  usePathname: () => path,
  useRouter: () => ({ push: jest.fn() }),
}));

jest.mock('@/features/post/api', () => {
  const actual = jest.requireActual('@/features/post/api');
  return { ...actual, listPublished: jest.fn(), listDrafts: jest.fn() };
});

jest.mock('@/features/organization/api/orgProfile', () => ({
  ...jest.requireActual('@/features/organization/api/orgProfile'),
  signOutOrg: jest.fn(),
}));

const mockedPublished = listPublished as jest.Mock;
const mockedDrafts = listDrafts as jest.Mock;

const record = (over: Partial<PostRecord> = {}): PostRecord => ({
  id: 'p1',
  accountType: 'organization',
  postType: 'internship_opening',
  status: 'published',
  title: 'Embedded Systems Intern',
  body: null,
  details: {},
  version: 1,
  publishedAt: '2026-11-02T10:00:00.000Z',
  createdAt: '2026-11-01T10:00:00.000Z',
  updatedAt: '2026-11-02T10:00:00.000Z',
  ...over,
});

const publishedPost = (i: number): PublishedPostRecord => ({
  ...record({ id: `p${i}`, title: `Post ${i}` }),
  likes: 3,
  comments: 2,
  reshares: 1,
});

const list = () => screen.getByRole('region', { name: /list$/ });

describe('OrgPostList', () => {
  beforeEach(() => {
    path = '/org/posts';
    mockedPublished.mockReset();
    mockedDrafts.mockReset();
  });

  describe('My posts', () => {
    it('shows post-row skeletons while the list loads, and again while a new page loads', async () => {
      let answer!: (value: unknown) => void;
      mockedPublished.mockReturnValue(new Promise((r) => (answer = r)));
      render(<OrgPostList mode="published" />);

      const skeleton = screen.getByTestId('org-posts-skeleton');
      expect(skeleton).toHaveAttribute('aria-busy', 'true');
      expect(skeleton).toHaveTextContent('Loading posts…');

      answer({ posts: [publishedPost(1)], total: 1 });
      expect(await screen.findByRole('link', { name: 'Post 1' })).toBeInTheDocument();
      expect(screen.queryByTestId('org-posts-skeleton')).toBeNull();
    });

    it('lists published posts with their type, date and engagement', async () => {
      mockedPublished.mockResolvedValue({ posts: [publishedPost(1)], total: 1 });
      render(<OrgPostList mode="published" />);

      const link = await screen.findByRole('link', { name: 'Post 1' });
      expect(link).toHaveAttribute('href', '/post/p1');
      expect(within(list()).getByText(/Internship Opening · Published/)).toBeInTheDocument();
      expect(within(list()).getByText('3 likes · 2 reviews · 1 reshares')).toBeInTheDocument();
      expect(screen.getByText('1 published post')).toBeInTheDocument();
      expect(screen.queryByRole('navigation', { name: 'Pages' })).toBeNull();
      expect(mockedPublished).toHaveBeenCalledWith(PAGE_SIZE, 0);
    });

    it('pages through a long list', async () => {
      const page1 = Array.from({ length: PAGE_SIZE }, (_, i) => publishedPost(i + 1));
      const page3 = Array.from({ length: 5 }, (_, i) => publishedPost(41 + i));
      mockedPublished
        .mockResolvedValueOnce({ posts: page1, total: 45 })
        .mockResolvedValueOnce({ posts: page1, total: 45 })
        .mockResolvedValueOnce({ posts: page3, total: 45 });
      render(<OrgPostList mode="published" />);

      expect(await screen.findByText('Showing 1–20 of 45')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled();

      fireEvent.click(screen.getByRole('button', { name: 'Next' }));
      expect(await screen.findByText('Showing 21–40 of 45')).toBeInTheDocument();
      expect(mockedPublished).toHaveBeenLastCalledWith(PAGE_SIZE, 20);

      fireEvent.click(screen.getByRole('button', { name: 'Next' }));
      expect(await screen.findByText('Showing 41–45 of 45')).toBeInTheDocument();
      expect(mockedPublished).toHaveBeenLastCalledWith(PAGE_SIZE, 40);
      expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
    });

    it('says so when nothing is published', async () => {
      mockedPublished.mockResolvedValue({ posts: [], total: 0 });
      render(<OrgPostList mode="published" />);

      expect(await screen.findByText(/Nothing published yet/)).toBeInTheDocument();
      expect(screen.getByText('0 published posts')).toBeInTheDocument();
    });

    it('is Our posts for an organisation, highlighted in the sidebar', async () => {
      mockedPublished.mockResolvedValue({ posts: [], total: 0 });
      render(<OrgPostList mode="published" />);

      await screen.findByText(/Nothing published yet/);
      expect(screen.getByRole('heading', { level: 1, name: 'Our posts' })).toBeInTheDocument();
      const nav = screen.getByRole('navigation', { name: 'Organisation dashboard' });
      expect(within(nav).getByRole('link', { name: 'Our posts' })).toHaveAttribute('aria-current', 'page');
      expect(within(nav).queryByRole('link', { name: 'My posts' })).toBeNull();
      expect(within(nav).queryByRole('link', { name: 'Feed' })).toBeNull();
    });
  });

  describe('Drafts', () => {
    beforeEach(() => {
      path = '/org/drafts';
    });

    it('lists drafts that resume in the composer', async () => {
      mockedDrafts.mockResolvedValue({
        drafts: [record({ id: 'd1', status: 'draft', title: null, postType: 'job_opening', publishedAt: null })],
        total: 1,
      });
      render(<OrgPostList mode="drafts" />);

      const resume = await screen.findByRole('link', { name: 'Untitled draft' });
      expect(resume).toHaveAttribute('href', '/create?draft=d1');
      expect(within(list()).getByText(/Job Opening · Edited/)).toBeInTheDocument();
      expect(screen.getByText('1 draft')).toBeInTheDocument();
      expect(mockedDrafts).toHaveBeenCalledWith(PAGE_SIZE, 0);
      expect(mockedPublished).not.toHaveBeenCalled();
    });

    it('offers a Create post button into the shared composer', async () => {
      mockedDrafts.mockResolvedValue({ drafts: [], total: 0 });
      render(<OrgPostList mode="drafts" />);

      expect(await screen.findByText('No drafts.')).toBeInTheDocument();
      // The sidebar offers the same destination; the header button does too.
      const creates = screen.getAllByRole('link', { name: 'Create post' });
      expect(creates.some((a) => a.getAttribute('href') === '/create')).toBe(true);
    });

    it('says so when there are no drafts', async () => {
      mockedDrafts.mockResolvedValue({ drafts: [], total: 0 });
      render(<OrgPostList mode="drafts" />);

      expect(await screen.findByText('No drafts.')).toBeInTheDocument();
    });
  });

  it('a failure shows the message and a retry that works', async () => {
    mockedPublished
      .mockRejectedValueOnce(new PostsError('Something went wrong. Please try again.', 500))
      .mockResolvedValueOnce({ posts: [publishedPost(1)], total: 1 });
    render(<OrgPostList mode="published" />);

    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByRole('link', { name: 'Post 1' })).toBeInTheDocument();
    expect(mockedPublished).toHaveBeenCalledTimes(2);
  });

  it('a signed-out visitor is sent to sign in', async () => {
    mockedPublished.mockRejectedValue(new PostsError('Please sign in again.', 401));
    render(<OrgPostList mode="published" />);

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Organisation sign in' })).toHaveAttribute('href', '/org/login');
  });
});
