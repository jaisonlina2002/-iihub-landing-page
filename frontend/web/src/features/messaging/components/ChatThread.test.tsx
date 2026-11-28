import { act, fireEvent, render, screen } from '@testing-library/react';

import type { ChatHandlers } from '@/features/messaging/hooks/useChatSocket';
import ChatThread from './ChatThread';

const fetchThread = jest.fn();
const sendMessage = jest.fn();
const markRead = jest.fn().mockResolvedValue(0);
const acceptRequest = jest.fn().mockResolvedValue({});
jest.mock('@/features/messaging/api/messaging', () => ({
  ...jest.requireActual('@/features/messaging/api/messaging'),
  fetchThread: (...a: unknown[]) => fetchThread(...a),
  sendMessage: (...a: unknown[]) => sendMessage(...a),
  markRead: (...a: unknown[]) => markRead(...a),
  acceptRequest: (...a: unknown[]) => acceptRequest(...a),
}));
let socket: ChatHandlers = {};
jest.mock('@/features/messaging/hooks/useChatSocket', () => ({
  useChatSocket: (handlers: ChatHandlers) => {
    socket = handlers;
  },
}));

const header = (over: Record<string, unknown> = {}) => ({
  id: 'c1',
  state: 'open',
  purpose: null,
  declineReason: null,
  requestToMe: false,
  initiatedByMe: true,
  createdAt: '2026-11-24T08:00:00.000Z',
  canReply: true,
  other: { id: 'u2', name: 'Riya Sharma', username: 'riya', avatarUrl: null, deleted: false },
  otherReadUpTo: null,
  trust: [{ kind: 'verified_student', label: 'Verified student · Bishop Heber College' }],
  context: { type: 'post', id: 'p1', available: true, title: 'Soil sensor capstone', postType: 'ug_stem_project' },
  online: null,
  replyWindow: null,
  ...over,
});
const msg = (id: string, body: string, mine: boolean, over: Record<string, unknown> = {}) => ({
  id,
  conversationId: 'c1',
  mine,
  clientMsgId: mine ? `cid-${id}` : null,
  kind: 'text',
  body,
  flags: [],
  held: false,
  createdAt: '2026-11-24T09:00:00.000Z',
  ...over,
});

async function open(page: { conversation: unknown; messages: unknown[] }, onBack = jest.fn()) {
  fetchThread.mockResolvedValue({ olderCursor: null, ...page });
  render(<ChatThread conversationId="c1" onBack={onBack} />);
  await act(async () => undefined);
  return onBack;
}

describe('ChatThread', () => {
  beforeEach(() => jest.clearAllMocks());

  it('shows the trust strip, the pinned post, the messages, and marks them read', async () => {
    await open({ conversation: header(), messages: [msg('m1', 'Hello there', false)] });
    expect(screen.getByText('Verified student · Bishop Heber College')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /From post:.*Soil sensor capstone/ })).toHaveAttribute('href', '/post/p1');
    expect(screen.getByText('Hello there')).toBeInTheDocument();
    expect(markRead).toHaveBeenCalledWith('c1', 'm1');
    // Phones get a back button to the list.
    expect(screen.getByRole('button', { name: 'Back to conversations' })).toBeInTheDocument();
  });

  it('keeps the composer visible on an open thread even if canReply arrives stale', async () => {
    await open({ conversation: header({ canReply: false }), messages: [msg('m1', 'Hi Sir', true)] });
    expect(screen.getByText('Hi Sir')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Message' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Send' })).toBeInTheDocument();
  });

  it('sends optimistically, and a failed send retries with the SAME client id (never a duplicate)', async () => {
    await open({ conversation: header(), messages: [] });
    sendMessage.mockRejectedValueOnce(new Error('offline'));
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Are you free Friday?' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    });
    const firstId = sendMessage.mock.calls[0][1];
    expect(screen.getByText('Are you free Friday?')).toBeInTheDocument();
    const retry = screen.getByRole('button', { name: 'Not sent. Retry' });

    sendMessage.mockResolvedValueOnce(msg('m9', 'Are you free Friday?', true, { clientMsgId: firstId }));
    await act(async () => {
      fireEvent.click(retry);
    });
    expect(sendMessage.mock.calls[1][1]).toBe(firstId);
    expect(screen.getAllByText('Are you free Friday?')).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Not sent. Retry' })).toBeNull();
  });

  it('adds a live message once, even if the socket echoes my own send', async () => {
    await open({ conversation: header(), messages: [msg('m1', 'Hi', true)] });
    await act(async () => {
      socket.onMessage?.(msg('m1', 'Hi', true) as never);
      socket.onMessage?.(msg('m2', 'Hello back', false) as never);
    });
    expect(screen.getAllByText('Hi')).toHaveLength(1);
    expect(screen.getByText('Hello back')).toBeInTheDocument();
  });

  it('a request to me: accept or decline, no composer until accepted', async () => {
    await open({
      conversation: header({ state: 'request', requestToMe: true, initiatedByMe: false, purpose: 'project_review', canReply: false }),
      messages: [msg('m1', 'Could you review my capstone?', false)],
    });
    expect(screen.queryByLabelText('Message')).toBeNull();
    expect(screen.getByText(/sent you a message request about project review/)).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Accept' }));
    });
    expect(acceptRequest).toHaveBeenCalledWith('c1');
  });

  it('my own request waits, and says an answer will come either way', async () => {
    await open({ conversation: header({ state: 'request', requestToMe: false, canReply: false }), messages: [msg('m1', 'Hi', true)] });
    expect(screen.getByText(/You’ll get a reply either way; requests close after 14 days/)).toBeInTheDocument();
  });

  it('warns about a payment ask, and closes when I block (the other side is never told)', async () => {
    const onBack = await open({
      conversation: header(),
      messages: [msg('m1', 'Pay the registration fee', false, { flags: ['payment_ask'] })],
    });
    expect(screen.getByText(/Genuine internships and mentors never ask you to pay/)).toBeInTheDocument();
    await act(async () => {
      socket.onRevoked?.({ conversationId: 'c1' });
    });
    expect(onBack).toHaveBeenCalled();
  });

  it('a held message tells only its sender it was not delivered', async () => {
    await open({ conversation: header(), messages: [msg('m1', 'call 98765 43210', true, { held: true, flags: ['off_platform'] })] });
    expect(screen.getByText(/Not delivered\. Phone numbers and links to other chat apps/)).toBeInTheDocument();
  });

  it('the options sheet offers clear, report and block', async () => {
    await open({ conversation: header(), messages: [] });
    fireEvent.click(screen.getByRole('button', { name: 'Conversation options' }));
    expect(screen.getByRole('dialog', { name: 'Conversation' })).toBeInTheDocument();
    for (const name of ['Mute notifications', 'Archive chat', 'Clear chat', 'Report/Block']) expect(screen.getByRole('button', { name })).toBeInTheDocument();
  });
});
