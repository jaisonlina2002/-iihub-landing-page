import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import UnsubscribePage from './page';

let query = '?token=abc.def';
jest.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(query) }));

const post = jest.fn();
jest.mock('@/shared/api-client/client', () => ({
  apiClient: { post: (...a: unknown[]) => post(...a) },
  getErrorMessage: (e: Error) => e.message,
}));

describe('Unsubscribe', () => {
  beforeEach(() => {
    post.mockReset();
    query = '?token=abc.def';
  });

  it('asks first, then switches the digest off with the token and no sign-in', async () => {
    post.mockResolvedValue({ data: { ok: true } });
    render(<UnsubscribePage />);

    expect(post).not.toHaveBeenCalled(); // opening the link (a mail scanner may) changes nothing
    await userEvent.click(screen.getByRole('button', { name: 'Stop the digest' }));

    expect(post).toHaveBeenCalledWith('/api/notifications/unsubscribe', { token: 'abc.def' });
    expect(await screen.findByRole('heading', { name: 'You are unsubscribed' })).toBeInTheDocument();
  });

  it('shows the server message for a bad link', async () => {
    post.mockRejectedValue(new Error('This link is not valid.'));
    render(<UnsubscribePage />);
    await userEvent.click(screen.getByRole('button', { name: 'Stop the digest' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('This link is not valid.');
  });

  it('cannot be pressed without a token', () => {
    query = '';
    render(<UnsubscribePage />);
    expect(screen.getByRole('button', { name: 'Stop the digest' })).toBeDisabled();
  });
});
