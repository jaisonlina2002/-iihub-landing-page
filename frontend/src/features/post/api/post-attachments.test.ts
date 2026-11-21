import { ApiError } from '../../../shared/api-client/client';

jest.mock('../../../shared/api-client/client', () => {
  const actual = jest.requireActual('../../../shared/api-client/client') as Record<string, unknown>;
  return {
    ...actual,
    apiClient: {
      post: jest.fn(),
      get: jest.fn(),
      delete: jest.fn(),
    },
  };
});

import { apiClient } from '../../../shared/api-client/client';
import { isNetworkFailure, uploadPostAttachment } from './post-attachments';

const post = apiClient.post as jest.Mock;
const get = apiClient.get as jest.Mock;

const ATTACHMENT = {
  id: 'att-1',
  postId: 'post-1',
  fileName: 'jd.pdf',
  contentType: 'application/pdf',
  sizeBytes: 1024,
  uploadedAt: '2026-11-10T00:00:00.000Z',
  scanStatus: 'pending' as const,
};

const file = new File([new Uint8Array(1024)], 'jd.pdf', {
  type: 'application/pdf',
});

/** A failure with no HTTP status: the connection dropped before any answer. */
const networkFailure = () =>
  new ApiError('Cannot reach the API at https://api.example/…', {
    code: 'ERR_NETWORK',
  });

beforeEach(() => {
  jest.clearAllMocks();
});

describe('uploadPostAttachment (a dropped connection must not duplicate)', () => {
  it('returns the stored attachment on the first try', async () => {
    post.mockResolvedValue({ data: { attachment: ATTACHMENT } });

    await expect(uploadPostAttachment('post-1', file)).resolves.toEqual(ATTACHMENT);
    expect(post).toHaveBeenCalledTimes(1);
    expect(get).not.toHaveBeenCalled();
  });

  it('asks the server before reporting a network failure, and does not send twice', async () => {
    // The POST landed but its reply was lost: the file IS on the server.
    post.mockRejectedValue(networkFailure());
    get.mockResolvedValue({ data: { attachments: [ATTACHMENT] } });

    await expect(uploadPostAttachment('post-1', file)).resolves.toEqual(ATTACHMENT);
    expect(get).toHaveBeenCalledTimes(1);
    // Only one POST: re-sending would have stored the file twice.
    expect(post).toHaveBeenCalledTimes(1);
  });

  it('sends once more when the server does not hold the file, then succeeds', async () => {
    post.mockRejectedValueOnce(networkFailure()).mockResolvedValueOnce({
      data: { attachment: ATTACHMENT },
    });
    get.mockResolvedValue({ data: { attachments: [] } });

    await expect(uploadPostAttachment('post-1', file)).resolves.toEqual(ATTACHMENT);
    expect(post).toHaveBeenCalledTimes(2);
  });

  it('gives up after the retry when the server still cannot be reached', async () => {
    post.mockRejectedValue(networkFailure());
    get.mockResolvedValue({ data: { attachments: [] } });

    await expect(uploadPostAttachment('post-1', file)).rejects.toThrow(
      /Cannot reach the API/,
    );
    expect(post).toHaveBeenCalledTimes(2);
    expect(get).toHaveBeenCalledTimes(2);
  });

  it('never asks or retries on an HTTP error - the server already answered', async () => {
    post.mockRejectedValue(
      new ApiError('File size must not exceed 20MB.', { status: 413 }),
    );

    await expect(uploadPostAttachment('post-1', file)).rejects.toThrow(
      /20MB/,
    );
    expect(post).toHaveBeenCalledTimes(1);
    expect(get).not.toHaveBeenCalled();
  });

  it('treats a lost list call as "cannot prove it" and retries the upload', async () => {
    post.mockRejectedValueOnce(networkFailure()).mockResolvedValueOnce({
      data: { attachment: ATTACHMENT },
    });
    get.mockRejectedValue(new ApiError('boom', { status: 500 }));

    await expect(uploadPostAttachment('post-1', file)).resolves.toEqual(ATTACHMENT);
    expect(post).toHaveBeenCalledTimes(2);
  });
});

describe('isNetworkFailure', () => {
  it('is true only when no HTTP status came back', () => {
    expect(isNetworkFailure(networkFailure())).toBe(true);
    expect(isNetworkFailure(new ApiError('nope', { status: 401 }))).toBe(false);
    expect(isNetworkFailure(new Error('plain'))).toBe(false);
    expect(isNetworkFailure(undefined)).toBe(false);
  });
});
