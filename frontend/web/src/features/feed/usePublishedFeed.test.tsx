import { act, renderHook, waitFor } from '@testing-library/react';

import { fetchPublishedFeed, type FeedPost } from '@/features/feed/api/feed';

import { usePublishedFeed } from './usePublishedFeed';

// Only the fetch is replaced (feed.ts and engagement.ts import each other, so no requireActual).
jest.mock('@/features/feed/api/feed', () => ({ fetchPublishedFeed: jest.fn() }));

const fetchMock = fetchPublishedFeed as jest.Mock;
const post = (id: string) => ({ id }) as unknown as FeedPost;
const ready = (ids: string[]) => ({ status: 'ready', page: { posts: ids.map(post), total: ids.length } });

/** A promise the test resolves by hand, so the in-between state can be looked at. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

describe('usePublishedFeed: the states the skeletons follow', () => {
  beforeEach(() => fetchMock.mockReset());

  it('starts loading with no posts (the page shows skeletons), then has them', async () => {
    fetchMock.mockResolvedValue(ready(['a']));
    const { result } = renderHook(() => usePublishedFeed());
    expect(result.current.posts).toBeNull();
    expect(result.current.status).toBe('loading');
    await waitFor(() => expect(result.current.posts).toHaveLength(1));
    expect(result.current.refreshing).toBe(false);
  });

  it('is refreshing while a pull to refresh reads the feed again, and swaps the new posts in', async () => {
    fetchMock.mockResolvedValueOnce(ready(['a']));
    const { result } = renderHook(() => usePublishedFeed());
    await waitFor(() => expect(result.current.posts).toHaveLength(1));

    const next = deferred<unknown>();
    fetchMock.mockReturnValueOnce(next.promise);
    let done!: Promise<void>;
    act(() => {
      done = result.current.refresh();
    });
    expect(result.current.refreshing).toBe(true);

    await act(async () => {
      next.resolve(ready(['b', 'c']));
      await done;
    });
    expect(result.current.refreshing).toBe(false);
    expect(result.current.posts?.map((p) => p.id)).toEqual(['b', 'c']);
  });

  it('puts the posts that were there back when a refresh fails', async () => {
    fetchMock.mockResolvedValueOnce(ready(['a']));
    const { result } = renderHook(() => usePublishedFeed());
    await waitFor(() => expect(result.current.posts).toHaveLength(1));

    fetchMock.mockResolvedValueOnce({ status: 'unreachable', message: 'down' });
    await act(async () => {
      await result.current.refresh();
    });
    expect(result.current.refreshing).toBe(false);
    expect(result.current.status).toBe('ready');
    expect(result.current.posts?.map((p) => p.id)).toEqual(['a']);
  });

  it('goes back to loading (skeletons) on Try again after a failed first load', async () => {
    fetchMock.mockResolvedValueOnce({ status: 'unreachable', message: 'down' });
    const { result } = renderHook(() => usePublishedFeed());
    await waitFor(() => expect(result.current.status).toBe('unreachable'));

    const next = deferred<unknown>();
    fetchMock.mockReturnValueOnce(next.promise);
    act(() => result.current.retry());
    expect(result.current.status).toBe('loading');
    expect(result.current.posts).toBeNull();

    await act(async () => {
      next.resolve(ready(['a']));
      await next.promise;
    });
    await waitFor(() => expect(result.current.posts).toHaveLength(1));
  });
});
