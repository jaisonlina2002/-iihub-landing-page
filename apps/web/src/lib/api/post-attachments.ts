import { apiClient } from './client';
import { normalizeApiError } from './api-error';

/**
 * PST-03 attachment contract, as asserted by
 * services/identity-access/src/post/attachments/post-attachments.http.spec.ts:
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
  scanStatus: 'pending' | 'clean' | 'infected';
}

/** The multipart field the backend expects (attachment-policy.ts: FIELD). */
const FIELD = 'file';

/** The shared 10 s timeout is too tight for a 20 MB file on a slow link. */
const UPLOAD_TIMEOUT_MS = 5 * 60 * 1000;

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
 */
export async function uploadPostAttachment(
  postId: string,
  file: File,
  onProgress?: (percent: number) => void,
): Promise<PostAttachment> {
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