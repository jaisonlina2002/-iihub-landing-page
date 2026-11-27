import { act, fireEvent, render, screen } from '@testing-library/react';

import MessageButton from './MessageButton';

const fetchCanMessage = jest.fn();
const startConversation = jest.fn();
jest.mock('@/features/messaging/api/messaging', () => ({
  ...jest.requireActual('@/features/messaging/api/messaging'),
  fetchCanMessage: (...a: unknown[]) => fetchCanMessage(...a),
  startConversation: (...a: unknown[]) => startConversation(...a),
}));

async function renderButton() {
  render(<MessageButton userId="u2" name="Riya Sharma" />);
  await act(async () => undefined);
}

describe('MessageButton: the profile Message action', () => {
  beforeEach(() => jest.clearAllMocks());

  it('is not drawn at all when the rule says no (never a button that then fails)', async () => {
    fetchCanMessage.mockResolvedValue({ mode: 'refuse', conversationId: null, state: null, replyWindow: null });
    await renderButton();
    expect(screen.queryByTestId('message-button')).toBeNull();
  });

  it('opens the existing chat straight away', async () => {
    fetchCanMessage.mockResolvedValue({ mode: 'open', conversationId: 'c9', state: 'open', replyWindow: null });
    await renderButton();
    expect(screen.getByRole('link', { name: /Message/ })).toHaveAttribute('href', '/messages?c=c9');
  });

  it('draws a labelled icon-only action for a profile row', async () => {
    fetchCanMessage.mockResolvedValue({ mode: 'open', conversationId: null, state: null, replyWindow: null });
    render(<MessageButton userId="u2" name="Riya Sharma" iconOnly />);
    await act(async () => undefined);
    const button = screen.getByTestId('message-button');
    expect(button).toHaveAttribute('aria-label', 'Message Riya Sharma');
    expect(button.className).toMatch(/h-11/);
    expect(button.textContent).toBe('');
  });

  it('opens the messaging flow for an entity page with no person id', () => {
    render(<MessageButton name="Acme Labs" href="/messages" iconOnly />);
    expect(screen.getByRole('link', { name: 'Message Acme Labs' })).toHaveAttribute('href', '/messages');
    expect(fetchCanMessage).not.toHaveBeenCalled();
  });

  it('a connection: a first message, then the chat opens', async () => {
    fetchCanMessage.mockResolvedValue({ mode: 'open', conversationId: null, state: null, replyWindow: null });
    startConversation.mockResolvedValue({ conversationId: 'c1', state: 'open', message: {} });
    await renderButton();
    fireEvent.click(screen.getByRole('button', { name: /Message/ }));
    expect(screen.getByRole('dialog', { name: 'Message Riya Sharma' })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Hi Riya!' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    });
    expect(startConversation).toHaveBeenCalledWith(expect.objectContaining({ userId: 'u2', body: 'Hi Riya!', purpose: undefined }));
  });

  it('shows the source post while composing and sends its id with the message', async () => {
    fetchCanMessage.mockResolvedValue({ mode: 'open', conversationId: null, state: null, replyWindow: null });
    startConversation.mockResolvedValue({ conversationId: 'c1', state: 'open', message: {} });
    render(<MessageButton userId="u2" name="Riya Sharma" contextPostId="p1" contextLabel="Job opening · Robotics Engineer" />);

    fireEvent.click(await screen.findByRole('button', { name: /Message/ }));
    expect(screen.getByText('From post:')).toBeInTheDocument();
    expect(screen.getByText('Job opening · Robotics Engineer')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Interested' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    });
    expect(startConversation).toHaveBeenCalledWith(expect.objectContaining({ contextPostId: 'p1' }));
  });

  it('a stranger who allows it: a structured request with a purpose, a short ask and a privacy line', async () => {
    fetchCanMessage.mockResolvedValue({
      mode: 'request',
      conversationId: null,
      state: null,
      replyWindow: { replyDays: 2, weeklySlots: 10, slotsLeft: 4, opensAgain: null },
    });
    startConversation.mockResolvedValue({ conversationId: 'c2', state: 'request', message: {} });
    await renderButton();
    fireEvent.click(screen.getByRole('button', { name: /Send a request/ }));

    const send = screen.getByRole('button', { name: 'Send request' });
    expect(screen.getByText(/Usually replies within 2 days · 4 of 10 request slots left this week/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Privacy' })).toHaveAttribute('href', '/privacy');
    fireEvent.change(screen.getByLabelText('Your short ask'), { target: { value: 'Could you review my capstone?' } });
    // A purpose is required before it can be sent.
    expect(send).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Project review' }));
    expect(send).toBeEnabled();
    await act(async () => {
      fireEvent.click(send);
    });
    expect(startConversation).toHaveBeenCalledWith(expect.objectContaining({ purpose: 'project_review' }));
  });

  it('says when the mentor’s weekly slots are full, and cannot be sent', async () => {
    fetchCanMessage.mockResolvedValue({
      mode: 'request',
      conversationId: null,
      state: null,
      replyWindow: { replyDays: 3, weeklySlots: 5, slotsLeft: 0, opensAgain: '2026-11-30' },
    });
    await renderButton();
    fireEvent.click(screen.getByRole('button', { name: /Send a request/ }));
    expect(screen.getByText(/All 5 request slots are taken this week/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Send request' })).toBeDisabled();
  });
});
