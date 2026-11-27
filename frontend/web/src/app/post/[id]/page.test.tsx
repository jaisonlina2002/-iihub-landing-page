import { render, screen, waitFor } from '@testing-library/react';

import PostPage from './page';

const fetchPostDetail = jest.fn();
const fetchPostDetailGraphql = jest.fn();

jest.mock('next/navigation', () => ({
  useParams: () => ({ id: 'post-1' }),
}));

jest.mock('@/shared/layout/AppShell', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

jest.mock('@/features/post/components/PostDetailPanel', () => ({
  __esModule: true,
  default: ({ post }: { post: { title: string | null } }) => <div data-testid="post-panel">{post.title}</div>,
}));

jest.mock('@/features/feed/api/engagement', () => ({
  fetchPostDetail: (...args: unknown[]) => fetchPostDetail(...args),
}));

jest.mock('@/features/feed/api/postDetailGraphql', () => ({
  fetchPostDetailGraphql: (...args: unknown[]) => fetchPostDetailGraphql(...args),
}));

describe('PostPage (REST default + GraphQL pilot flag)', () => {
  const orig = process.env.NEXT_PUBLIC_GRAPHQL_POST_PILOT;

  afterEach(() => {
    process.env.NEXT_PUBLIC_GRAPHQL_POST_PILOT = orig;
    fetchPostDetail.mockReset();
    fetchPostDetailGraphql.mockReset();
  });

  it('uses REST fetchPostDetail by default', async () => {
    delete process.env.NEXT_PUBLIC_GRAPHQL_POST_PILOT;
    fetchPostDetail.mockResolvedValue({ status: 'ready', post: { id: 'post-1', title: 'REST Post' } });

    render(<PostPage />);

    await waitFor(() => expect(screen.getByTestId('post-panel')).toHaveTextContent('REST Post'));
    expect(fetchPostDetail).toHaveBeenCalledWith('post-1');
    expect(fetchPostDetailGraphql).not.toHaveBeenCalled();
  });

  it('uses GraphQL fetchPostDetailGraphql when NEXT_PUBLIC_GRAPHQL_POST_PILOT is true', async () => {
    process.env.NEXT_PUBLIC_GRAPHQL_POST_PILOT = 'true';
    fetchPostDetailGraphql.mockResolvedValue({ status: 'ready', post: { id: 'post-1', title: 'GQL Post' } });

    render(<PostPage />);

    await waitFor(() => expect(screen.getByTestId('post-panel')).toHaveTextContent('GQL Post'));
    expect(fetchPostDetailGraphql).toHaveBeenCalledWith('post-1');
    expect(fetchPostDetail).not.toHaveBeenCalled();
  });
});
