import { apiClient, isApiError, type ApiError } from '../../../shared/api-client/client';
import { normalizeApiError } from '../../../shared/api-client/api-error';

/**
 * PST-03 attachment contract, as asserted by
 * backend/apps/post-service/post/attachments/post-attachments.http.spec.ts:
 * upload is multipart with one field "file" and answers 201 with
 * { attachment }, list answers { attachments }, delete answers 204.
 * Uploads target a post or draft that already exists on the server.
 */
export interface PostAttachment {
  id: string;
  postId: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  uploadedAt: string;
  /** The virus check runs on the server after the upload: pending, then clean, infected or failed;
   *  stalled when it could not run for three days (the file is kept and checked again). */
  scanStatus: 'pending' | 'clean' | 'infected' | 'failed' | 'stalled';
  /** Who may download it: every reader, or only people the owner approves. Older servers send none (open). */
  access?: 'open' | 'on_request';
}

/** The multipart field the backend expects (attachment-policy.ts: FIELD). */
const FIELD = 'file';

/** The shared 10 s timeout is too tight for a 20 MB file on a slow link. */
const UPLOAD_TIMEOUT_MS = 5 * 60 * 1000;

/**
 * A failure with no HTTP status never reached an answer: the connection was
 * dropped, the network changed, or the response was lost in transit. Only
 * those are worth asking the server about - every HTTP error (401, 413, 422…)
 * already told us the file was not stored.
 */
export function isNetworkFailure(error: unknown): error is ApiError {
  return isApiError(error) && error.status === undefined;
}

/**
 * Whether the server already holds this exact file (same name and size) for
 * this post. Asked after a network failure, because a request whose response
 * was lost may well have succeeded on the server: declaring it failed and
 * retrying blindly would store the file twice. A list failure answers "cannot
 * prove it", which is safe - the upload is then retried normally.
 */
async function alreadyStored(
  postId: string,
  file: File,
): Promise<PostAttachment | null> {
  try {
    const rows = await listPostAttachments(postId);
    return (
      rows.find((row) => row.fileName === file.name && row.sizeBytes === file.size) ?? null
    );
  } catch {
    return null;
  }
}

/** `GET /api/posts/:postId/attachments` — every attachment of one post. */
export async function listPostAttachments(
  postId: string,
): Promise<PostAttachment[]> {
  try {
    const { data } = await apiClient.get<{ attachments: PostAttachment[] }>(
      `/api/posts/${postId}/attachments`,
    );
    return data.attachments;
  } catch (error) {
    throw normalizeApiError(error);
  }
}

/**
 * `POST /api/posts/:postId/attachments` — 201 with the stored attachment.
 * axios drops the JSON Content-Type for FormData so the browser can set the
 * multipart boundary itself; progress is 0–100 for the upload phase only.
 *
 * A network-level failure (no HTTP status) is checked against the server
 * before it is reported: the response may simply have been lost while the
 * file was stored, and re-sending then would duplicate it. Only when the file
 * is provably absent is the upload sent once more, so a dropped connection on
 * a phone costs one extra round trip instead of a failed attachment.
 */
export async function uploadPostAttachment(
  postId: string,
  file: File,
  onProgress?: (percent: number) => void,
): Promise<PostAttachment> {
  const send = async (): Promise<PostAttachment> => {
    const body = new FormData();
    body.append(FIELD, file);
    try {
      const { data } = await apiClient.post<{ attachment: PostAttachment }>(
        `/api/posts/${postId}/attachments`,
        body,
        {
          // The client defaults to application/json; for a FormData body the
          // browser must set the multipart header and boundary itself, or the
          // server's multer sees no file at all ("Choose a file to upload.").
          headers: { "Content-Type": undefined },
          timeout: UPLOAD_TIMEOUT_MS,
          onUploadProgress: (event) => {
            if (!onProgress || !event.total) return;
            onProgress(Math.round((event.loaded / event.total) * 100));
          },
        },
      );
      return data.attachment;
    } catch (error) {
      throw normalizeApiError(error);
    }
  };

  try {
    return await send();
  } catch (error) {
    if (!isNetworkFailure(error)) throw error;
    const stored = await alreadyStored(postId, file);
    if (stored) return stored; // the first attempt landed; the reply was lost
    try {
      return await send();
    } catch (retryError) {
      const storedAfterRetry = await alreadyStored(postId, file);
      if (storedAfterRetry) return storedAfterRetry;
      throw retryError;
    }
  }
}

/** `DELETE /api/posts/:postId/attachments/:attachmentId` — answers 204. */
export async function removePostAttachment(
  postId: string,
  attachmentId: string,
): Promise<void> {
  try {
    await apiClient.delete(
      `/api/posts/${postId}/attachments/${attachmentId}`,
    );
  } catch (error) {
    throw normalizeApiError(error);
  }
}