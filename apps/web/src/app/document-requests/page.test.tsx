import { act, fireEvent, render, screen, within } from '@testing-library/react';

import DocumentRequestsPage from './page';

jest.mock('@/components/app/AppShell', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

const fetchAccessInbox = jest.fn();
const decideAccessRequest = jest.fn();
jest.mock('@/lib/api/document-access', () => ({
  fetchAccessInbox: (...a: unknown[]) => fetchAccessInbox(...a),
  decideAccessRequest: (...a: unknown[]) => decideAccessRequest(...a),
}));

const item = (id: string, status = 'pending', name = 'Rohan Sharma') => ({
  id,
  status,
  createdAt: '2026-11-12T10:00:00.000Z',
  decidedAt: null,
  canRequestAgainAt: null,
  post: { id: 'p1', title: 'Phased-array radar' },
  attachment: { id: 'a1', fileName: 'design.pdf' },
  requester: { id: 'u2', displayName: name, username: 'rohan.s', avatarUrl: null },
});

async function renderPage() {
  render(<DocumentRequestsPage />);
  await act(async () => undefined);
}

describe('File requests page: the owner decides who gets a file', () => {
  beforeEach(() => jest.resetAllMocks());

  it('lists waiting requests with who asked, for which file, on which post', async () => {
    fetchAccessInbox.mockResolvedValue({ requests: [item('r1')], nextCursor: null });
    await renderPage();

    expect(fetchAccessInbox).toHaveBeenCalledWith('pending');
    const row = screen.getByTestId('request-r1');
    expect(row).toHaveTextContent('Rohan Sharma');
    expect(row).toHaveTextContent('@rohan.s');
    expect(row).toHaveTextContent('design.pdf');
    expect(within(row).getByRole('link', { name: 'Phased-array radar' })).toHaveAttribute('href', '/post/p1');
    expect(screen.getByText(/carries their @username as a watermark/)).toBeInTheDocument();
  });

  it('approving removes the row from Waiting and confirms in words', async () => {
    fetchAccessInbox.mockResolvedValue({ requests: [item('r1')], nextCursor: null });
    decideAccessRequest.mockResolvedValue({ ...item('r1', 'approved') });
    await renderPage();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /^Approve Rohan Sharma/ }));
    });
    expect(decideAccessRequest).toHaveBeenCalledWith('r1', 'approve');
    expect(screen.queryByTestId('request-r1')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Rohan Sharma can now download design.pdf.');
  });

  it('the Approved tab offers to withdraw access', async () => {
    fetchAccessInbox.mockResolvedValueOnce({ requests: [], nextCursor: null });
    fetchAccessInbox.mockResolvedValueOnce({ requests: [item('r2', 'approved')], nextCursor: null });
    decideAccessRequest.mockResolvedValue(item('r2', 'revoked'));
    await renderPage();
    expect(screen.getByText('No one is waiting for a file.')).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByRole('tab', { name: 'Approved' }));
    });
    expect(fetchAccessInbox).toHaveBeenLastCalledWith('approved');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Withdraw access/ }));
    });
    expect(decideAccessRequest).toHaveBeenCalledWith('r2', 'revoke');
  });

  it('pages with the cursor and never shows a row twice', async () => {
    fetchAccessInbox
      .mockResolvedValueOnce({ requests: [item('r1')], nextCursor: 'c1' })
      .mockResolvedValueOnce({ requests: [item('r1'), item('r3', 'pending', 'Meera Iyer')], nextCursor: null });
    await renderPage();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
    });
    expect(fetchAccessInbox).toHaveBeenLastCalledWith('pending', 'c1');
    expect(screen.getAllByTestId(/^request-/)).toHaveLength(2);
    expect(screen.queryByRole('button', { name: 'Show more' })).not.toBeInTheDocument();
  });

  it('says so when a decision fails and keeps the row', async () => {
    fetchAccessInbox.mockResolvedValue({ requests: [item('r1')], nextCursor: null });
    decideAccessRequest.mockRejectedValue(new Error('This request has already been decided.'));
    await renderPage();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /^Decline/ }));
    });
    expect(screen.getByRole('alert')).toHaveTextContent('already been decided');
    expect(screen.getByTestId('request-r1')).toBeInTheDocument();
  });
});
