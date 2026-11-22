import { act, renderHook, waitFor } from '@testing-library/react';

import { usePublishedFeed } from './usePublishedFeed';
import { fetchPublishedFeed, type FeedPost } from '@/features/feed/api/feed';
import { deletePost } from '@/features/post/api';

jest.mock('@/features/feed/api/feed', () => ({ fetchPublishedFeed: jest.fn() }));
jest.mock('@/features/post/api', () => ({ deletePost: jest.fn() }));
const fetchFeed = fetchPublishedFeed as jest.MockedFunction<typeof fetchPublishedFeed>;
const apiDelete = deletePost as jest.MockedFunction<typeof deletePost>;

const post = (id: string) => ({ id, postType: 'ug_stem_project', title: id }) as unknown as FeedPost;

async function loaded() {
  fetchFeed.mockResolvedValue({ status: 'ready', page: { posts: [post('a'), post('b'), post('c')], total: 3 } });
  const hook = renderHook(() => usePublishedFeed());
  await waitFor(() => expect(hook.result.current.posts).toHaveLength(3));
  return hook;
}

describe('usePublishedFeed.deletePost', () => {
  beforeEach(() => apiDelete.mockReset());

  it('removes the post at once and keeps it gone when the server agrees', async () => {
    let finish: () => void = () => {};
    apiDelete.mockReturnValue(new Promise<void>((resolve) => (finish = resolve)));
    const { result } = await loaded();
    let pending: Promise<void> = Promise.resolve();
    act(() => {
      pending = result.current.deletePost('b');
    });
    // Optimistic: gone before the server answers.
    expect(result.current.posts?.map((p) => p.id)).toEqual(['a', 'c']);
    expect(result.current.total).toBe(2);
    await act(async () => {
      finish();
      await pending;
    });
    expect(result.current.posts?.map((p) => p.id)).toEqual(['a', 'c']);
    expect(result.current.notice).toBeNull();
  });

  it('puts the post back in its place, with a notice, when the server refuses', async () => {
    apiDelete.mockRejectedValue(new Error('Published posts cannot be deleted yet.'));
    const { result } = await loaded();
    await act(async () => {
      await result.current.deletePost('b');
    });
    expect(result.current.posts?.map((p) => p.id)).toEqual(['a', 'b', 'c']);
    expect(result.current.total).toBe(3);
    expect(result.current.notice).toBe('The post could not be deleted. Published posts cannot be deleted yet.');
    act(() => result.current.dismissNotice());
    expect(result.current.notice).toBeNull();
  });
});
