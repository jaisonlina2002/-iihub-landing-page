import { act, fireEvent, render, screen } from '@testing-library/react';

import DocumentAccessButton, { navigation } from './DocumentAccessButton';

const fetchAccessStatus = jest.fn();
const requestAccess = jest.fn();
const fetchDownloadLink = jest.fn();
jest.mock('@/features/post/api/document-access', () => ({
  fetchAccessStatus: (...a: unknown[]) => fetchAccessStatus(...a),
  requestAccess: (...a: unknown[]) => requestAccess(...a),
  fetchDownloadLink: (...a: unknown[]) => fetchDownloadLink(...a),
}));

const request = (status: string, extra: Record<string, unknown> = {}) => ({
  id: 'r1',
  status,
  createdAt: '2026-11-12T10:00:00.000Z',
  decidedAt: status === 'pending' ? null : '2026-11-12T11:00:00.000Z',
  canRequestAgainAt: null,
  ...extra,
});

async function renderButton() {
  render(<DocumentAccessButton postId="p1" attachmentId="a1" fileName="design.pdf" />);
  await act(async () => undefined);
}

describe('DocumentAccessButton: one "on request" file', () => {
  beforeEach(() => {
    jest.resetAllMocks();
  });

  it('lets a reader ask, says what the owner will see, then shows the request as waiting', async () => {
    fetchAccessStatus.mockResolvedValue({ access: 'on_request', isManager: false, request: null });
    requestAccess.mockResolvedValue(request('pending'));
    await renderButton();

    expect(screen.getByText(/The owner will see your name and @username/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Privacy' })).toHaveAttribute('href', '/privacy');

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Request access to design.pdf/ }));
    });
    expect(requestAccess).toHaveBeenCalledWith('p1', 'a1');
    expect(screen.getByText('Requested · waiting for the owner')).toBeInTheDocument();
  });

  it('downloads an approved file through a fresh signed link', async () => {
    const go = jest.spyOn(navigation, 'go').mockImplementation(() => undefined);
    fetchAccessStatus.mockResolvedValue({ access: 'on_request', isManager: false, request: request('approved') });
    fetchDownloadLink.mockResolvedValue({ url: 'http://api/api/documents/download?token=t', expiresAt: '2026-11-12T12:00:00.000Z' });
    await renderButton();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Download watermarked copy/ }));
    });
    expect(go).toHaveBeenCalledWith('http://api/api/documents/download?token=t');
  });

  it('re-reads the state when a download is refused (access withdrawn meanwhile)', async () => {
    fetchAccessStatus
      .mockResolvedValueOnce({ access: 'on_request', isManager: false, request: request('approved') })
      .mockResolvedValueOnce({ access: 'on_request', isManager: false, request: request('revoked', { canRequestAgainAt: '2999-01-01T00:00:00.000Z' }) });
    fetchDownloadLink.mockRejectedValue(new Error('The owner has not approved your request for this file.'));
    await renderButton();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Download watermarked copy/ }));
    });
    expect(screen.getByRole('alert')).toHaveTextContent('The owner has not approved your request');
    expect(screen.getByText(/Access withdrawn · ask again after/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Ask again/ })).not.toBeInTheDocument();
  });

  it('offers to ask again once the cool-down after a decline has passed', async () => {
    fetchAccessStatus.mockResolvedValue({
      access: 'on_request',
      isManager: false,
      request: request('rejected', { canRequestAgainAt: '2000-01-01T00:00:00.000Z' }),
    });
    await renderButton();
    expect(screen.getByRole('button', { name: /Ask again/ })).toBeInTheDocument();
  });

  it("gives the post's owner a plain download link", async () => {
    fetchAccessStatus.mockResolvedValue({ access: 'on_request', isManager: true, request: null });
    await renderButton();
    expect(screen.getByRole('link', { name: /Download design.pdf/ })).toHaveAttribute(
      'href',
      expect.stringContaining('/api/feed/p1/attachments/a1/file'),
    );
  });

  it('shows the server message when the reader may not ask (unverified email)', async () => {
    fetchAccessStatus.mockResolvedValue({ access: 'on_request', isManager: false, request: null });
    requestAccess.mockRejectedValue(new Error('Verify your email address before asking for files.'));
    await renderButton();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Request access/ }));
    });
    expect(screen.getByRole('alert')).toHaveTextContent('Verify your email address');
  });
});
