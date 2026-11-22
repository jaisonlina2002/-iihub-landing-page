import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { ApiError } from '@/shared/api-client/client';
import { listPostAttachments, uploadPostAttachment } from '@/features/post/api/post-attachments';

import AttachmentUploader from './AttachmentUploader';

jest.mock('@/features/post/api/post-attachments', () => ({
  isNetworkFailure: (error: unknown) =>
    typeof error === 'object' &&
    error !== null &&
    (error as { status?: number }).status === undefined,
  listPostAttachments: jest.fn(),
  removePostAttachment: jest.fn(),
  uploadPostAttachment: jest.fn(),
}));

// The auto-fill reader pulls in pdf.js / mammoth / OCR: not under test here.
jest.mock('@/features/post/autofill/extract-document', () => ({
  documentKindOf: () => false,
  extractDocumentText: jest.fn(async () => ''),
}));

const upload = uploadPostAttachment as jest.Mock;
const list = listPostAttachments as jest.Mock;

const ATTACHMENT = {
  id: 'att-1',
  postId: 'post-1',
  fileName: 'jd.pdf',
  contentType: 'application/pdf',
  sizeBytes: 3,
  uploadedAt: '2026-11-10T00:00:00.000Z',
  scanStatus: 'pending' as const,
};

const file = new File(['pdf'], 'jd.pdf', { type: 'application/pdf' });

function pick() {
  const input = screen.getByLabelText('Choose files') as HTMLInputElement;
  fireEvent.change(input, { target: { files: [file] } });
}

beforeEach(() => {
  jest.clearAllMocks();
  list.mockResolvedValue([]);
});

describe('AttachmentUploader', () => {
  it('shows an honest network message with a Retry that really re-sends', async () => {
    upload.mockRejectedValue(
      new ApiError('Cannot reach the API at https://api.example/x', {
        code: 'ERR_NETWORK',
      }),
    );
    render(<AttachmentUploader postId="post-1" />);

    pick();

    expect(
      await screen.findByText(/Could not reach the server to save this file/i),
    ).toBeInTheDocument();
    const retry = screen.getByRole('button', { name: 'Retry' });
    expect(upload).toHaveBeenCalledTimes(1);

    // The connection came back: the retry stores the file and says so.
    upload.mockResolvedValue(ATTACHMENT);
    fireEvent.click(retry);

    await waitFor(() =>
      expect(screen.getByText('Uploaded. Checking for viruses…')).toBeInTheDocument(),
    );
    expect(upload).toHaveBeenCalledTimes(2);
    expect(
      screen.queryByText(/Could not reach the server to save this file/i),
    ).not.toBeInTheDocument();
  });

  it("keeps the server's own message for an HTTP error, with Retry to try again", async () => {
    upload.mockRejectedValue(
      new ApiError('File size must not exceed 20MB.', { status: 413 }),
    );
    render(<AttachmentUploader postId="post-1" />);

    pick();

    expect(await screen.findByText(/20MB/)).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Retry' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/Could not reach the server to save this file/i),
    ).not.toBeInTheDocument();
  });

  it('offers no Retry for a file the local allowlist rejected - nothing was sent', async () => {
    render(<AttachmentUploader postId="post-1" />);

    const bad = new File(['x'], 'notes.txt', { type: 'text/plain' });
    const input = screen.getByLabelText('Choose files') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [bad] } });

    expect(
      await screen.findByText(/That file type is not allowed/i),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
    expect(upload).not.toHaveBeenCalled();
  });

  it('checks back while the virus check runs, then shows its result', async () => {
    jest.useFakeTimers();
    try {
      upload.mockResolvedValue(ATTACHMENT);
      render(<AttachmentUploader postId="post-1" />);
      pick();
      expect(await screen.findByText('Uploaded. Checking for viruses…')).toBeInTheDocument();

      list.mockResolvedValue([{ ...ATTACHMENT, scanStatus: 'clean' }]);
      await jest.advanceTimersByTimeAsync(3000);

      await waitFor(() => expect(screen.getByText('Uploaded.')).toBeInTheDocument());
    } finally {
      jest.useRealTimers();
    }
  });

  it('says plainly when a file failed the virus check', async () => {
    upload.mockResolvedValue({ ...ATTACHMENT, scanStatus: 'infected' });
    render(<AttachmentUploader postId="post-1" />);
    pick();

    expect(await screen.findByText('Failed the virus check. Remove it.')).toBeInTheDocument();
  });
});
