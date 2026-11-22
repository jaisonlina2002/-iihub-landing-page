import { act, fireEvent, render, screen } from '@testing-library/react';

import type { PostComment } from '@/features/feed/api/engagement';

import ReplyThread from './ReplyThread';

const fetchReplies = jest.fn();
const addReply = jest.fn();
const deleteComment = jest.fn();
jest.mock('@/features/feed/api/engagement', () => ({
  COMMENT_MAX: 1000,
  fetchReplies: (...a: unknown[]) => fetchReplies(...a),
  addReply: (...a: unknown[]) => addReply(...a),
  deleteComment: (...a: unknown[]) => deleteComment(...a),
}));

const comment = (over: Partial<PostComment> = {}): PostComment => ({
  id: 'c1',
  body: 'Great work',
  createdAt: '2026-11-12T10:00:00.000Z',
  author: { displayName: 'Asha Rao', avatarUrl: null, username: 'asha' },
  mine: false,
  parentId: null,
  rootId: null,
  replyCount: 0,
  replyTo: null,
  mentions: [],
  deleted: false,
  ...over,
});

const reply = (id: string, body: string, mine = false): PostComment =>
  comment({ id, body, mine, parentId: 'c1', author: { displayName: mine ? 'Me' : 'Rohan', avatarUrl: null, username: mine ? 'me' : 'rohan' } });

describe('ReplyThread: replies under one review', () => {
  beforeEach(() => jest.resetAllMocks());

  it('shows the reply count and loads replies only when opened', async () => {
    fetchReplies.mockResolvedValue({ comments: [reply('r1', 'Agreed')], nextCursor: null });
    render(<ReplyThread postId="p1" comment={comment({ replyCount: 1 })} />);

    expect(fetchReplies).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'View 1 reply' }));
    });
    expect(fetchReplies).toHaveBeenCalledWith('p1', 'c1', null);
    expect(screen.getByText('Agreed')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Hide replies' })).toHaveAttribute('aria-expanded', 'true');
  });

  it('posts a reply, lists it and reports +1 to the post count', async () => {
    const onTotalChange = jest.fn();
    addReply.mockResolvedValue(reply('r2', 'Thanks!', true));
    render(<ReplyThread postId="p1" comment={comment()} onTotalChange={onTotalChange} />);

    fireEvent.click(screen.getByRole('button', { name: 'Reply to Asha Rao' }));
    const box = screen.getByLabelText('Reply to Asha Rao');
    expect(box).toHaveFocus();
    fireEvent.change(box, { target: { value: '  Thanks!  ' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Post reply' }));
    });

    expect(addReply).toHaveBeenCalledWith('p1', 'c1', 'Thanks!');
    expect(screen.getByText('Thanks!')).toBeInTheDocument();
    expect(onTotalChange).toHaveBeenCalledWith(1);
    expect(screen.getByRole('button', { name: 'Hide replies' })).toBeInTheDocument();
  });

  it('replying to a reply still posts under the top-level review', async () => {
    fetchReplies.mockResolvedValue({ comments: [reply('r1', 'Agreed')], nextCursor: null });
    addReply.mockResolvedValue(reply('r3', 'Me too', true));
    render(<ReplyThread postId="p1" comment={comment({ replyCount: 1 })} />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'View 1 reply' }));
    });

    fireEvent.click(screen.getByRole('button', { name: 'Reply to Rohan' }));
    fireEvent.change(screen.getByLabelText('Reply to Rohan'), { target: { value: 'Me too' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Post reply' }));
    });
    expect(addReply).toHaveBeenCalledWith('p1', 'c1', 'Me too');
  });

  it('pages through replies without duplicates', async () => {
    fetchReplies
      .mockResolvedValueOnce({ comments: [reply('r1', 'One')], nextCursor: 'cur1' })
      .mockResolvedValueOnce({ comments: [reply('r1', 'One'), reply('r2', 'Two')], nextCursor: null });
    render(<ReplyThread postId="p1" comment={comment({ replyCount: 2 })} />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'View 2 replies' }));
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Show more replies' }));
    });

    expect(fetchReplies).toHaveBeenLastCalledWith('p1', 'c1', 'cur1');
    expect(screen.getAllByText('One')).toHaveLength(1);
    expect(screen.getByText('Two')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Show more replies' })).not.toBeInTheDocument();
  });

  it('deletes your own reply and reports -1', async () => {
    const onTotalChange = jest.fn();
    fetchReplies.mockResolvedValue({ comments: [reply('r1', 'Mine', true)], nextCursor: null });
    deleteComment.mockResolvedValue(undefined);
    render(<ReplyThread postId="p1" comment={comment({ replyCount: 1 })} onTotalChange={onTotalChange} />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'View 1 reply' }));
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Delete reply' }));
    });

    expect(deleteComment).toHaveBeenCalledWith('p1', 'r1');
    expect(screen.queryByText('Mine')).not.toBeInTheDocument();
    expect(onTotalChange).toHaveBeenCalledWith(-1);
  });

  it('says so when a reply fails, and keeps the text', async () => {
    addReply.mockRejectedValue(new Error('down'));
    render(<ReplyThread postId="p1" comment={comment()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Reply to Asha Rao' }));
    fireEvent.change(screen.getByLabelText('Reply to Asha Rao'), { target: { value: 'Hello' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Post reply' }));
    });
    expect(screen.getByRole('alert')).toHaveTextContent('Your reply was not posted.');
    expect(screen.getByLabelText('Reply to Asha Rao')).toHaveValue('Hello');
  });
});
