import { act, renderHook, waitFor } from '@testing-library/react';

import { PostsError, discardDraft, listDrafts, type PostRecord } from './api';
import { useDrafts } from './useDrafts';

// The screens' contract with the service: limit/offset pages, totals, and
// failures that must never look like an empty list.
jest.mock('./api', () => ({
  ...jest.requireActual('./api'),
  listDrafts: jest.fn(),
  discardDraft: jest.fn(),
}));

const listMock = listDrafts as jest.Mock;
const discardMock = discardDraft as jest.Mock;

const draft = (id: string): PostRecord => ({
  id,
  accountType: 'individual',
  postType: 'hackathon',
  status: 'draft',
  title: `Draft ${id}`,
  body: 'Body of the draft.',
  details: {},
  version: 1,
  publishedAt: null,
  createdAt: '2026-10-30T00:00:00.000Z',
  updatedAt: '2026-10-30T00:00:00.000Z',
});

describe('useDrafts', () => {
  beforeEach(() => {
    listMock.mockReset();
    discardMock.mockReset();
    discardMock.mockResolvedValue(undefined);
  });

  it('loads the first page at offset 0 and reports the full total', async () => {
    listMock.mockResolvedValue({ drafts: [draft('d1')], total: 3 });
    const { result } = renderHook(() => useDrafts());

    // null while loading — the screen can tell loading apart from empty.
    expect(result.current.drafts).toBeNull();

    await waitFor(() => expect(result.current.drafts).toHaveLength(1));
    expect(listMock).toHaveBeenCalledWith(20, 0);
    expect(result.current.total).toBe(3);
    expect(result.current.error).toBeNull();
    expect(result.current.loadingMore).toBe(false);
  });

  it('appends the next page behind the drafts already shown', async () => {
    listMock.mockResolvedValueOnce({ drafts: [draft('d1'), draft('d2')], total: 4 });
    const { result } = renderHook(() => useDrafts());
    await waitFor(() => expect(result.current.drafts).toHaveLength(2));

    listMock.mockResolvedValueOnce({ drafts: [draft('d3'), draft('d4')], total: 4 });
    act(() => {
      result.current.loadMore();
    });

    await waitFor(() => expect(result.current.drafts).toHaveLength(4));
    // The offset is how many are already on screen — pages line up in order.
    expect(listMock).toHaveBeenLastCalledWith(20, 2);
    expect(result.current.loadingMore).toBe(false);
    expect(result.current.error).toBeNull();
  });

  it('does not ask for a page the server says does not exist', async () => {
    listMock.mockResolvedValue({ drafts: [draft('d1')], total: 1 });
    const { result } = renderHook(() => useDrafts());
    await waitFor(() => expect(result.current.drafts).toHaveLength(1));

    act(() => {
      result.current.loadMore();
    });
    expect(listMock).toHaveBeenCalledTimes(1);
    expect(result.current.loadingMore).toBe(false);
  });

  it('keeps a failed load from looking like an empty list, and retries the same ask', async () => {
    listMock.mockRejectedValueOnce(
      new PostsError('We could not reach the server. Check your connection and try again.'),
    );
    const { result } = renderHook(() => useDrafts());

    await waitFor(() => expect(result.current.error).toMatch(/We could not reach the server/));
    expect(result.current.drafts).toBeNull(); // error, not "nothing here"

    listMock.mockResolvedValueOnce({ drafts: [draft('d1')], total: 1 });
    act(() => {
      result.current.retry();
    });

    await waitFor(() => expect(result.current.drafts).toHaveLength(1));
    expect(result.current.error).toBeNull();
    expect(listMock).toHaveBeenLastCalledWith(20, 0); // the first page again
  });

  it('keeps the list on screen when a later page fails, and retries that exact page', async () => {
    listMock.mockResolvedValueOnce({ drafts: [draft('d1')], total: 3 });
    const { result } = renderHook(() => useDrafts());
    await waitFor(() => expect(result.current.drafts).toHaveLength(1));

    listMock.mockRejectedValueOnce(
      new PostsError('We could not reach the server. Check your connection and try again.'),
    );
    act(() => {
      result.current.loadMore();
    });
    await waitFor(() => expect(result.current.error).toMatch(/could not reach the server/));
    expect(result.current.drafts).toHaveLength(1); // nothing vanished

    listMock.mockResolvedValueOnce({ drafts: [draft('d2')], total: 3 });
    act(() => {
      result.current.retry();
    });

    await waitFor(() => expect(result.current.drafts).toHaveLength(2));
    // The retry repeats the page that failed — not a restart from scratch.
    expect(listMock).toHaveBeenLastCalledWith(20, 1);
    expect(result.current.error).toBeNull();
  });

  it('removes a draft at once, with its total, and rolls back when the server refuses', async () => {
    listMock.mockResolvedValue({ drafts: [draft('d1'), draft('d2')], total: 2 });
    const { result } = renderHook(() => useDrafts());
    await waitFor(() => expect(result.current.drafts).toHaveLength(2));

    await act(async () => {
      await result.current.remove('d2');
    });
    expect(result.current.drafts).toEqual([draft('d1')]);
    expect(result.current.total).toBe(1);
    expect(discardMock).toHaveBeenCalledWith('d2');

    // The server refuses (say, a race with publishing): the draft comes back.
    discardMock.mockRejectedValueOnce(new Error('Draft has already been published.'));
    await act(async () => {
      await result.current.remove('d1');
    });
    expect(result.current.drafts).toEqual([draft('d1')]);
    expect(result.current.total).toBe(1);
    expect(result.current.error).toBe('Draft has already been published.');
  });
});
