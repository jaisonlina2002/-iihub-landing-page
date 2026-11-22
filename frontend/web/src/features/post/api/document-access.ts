import { API_BASE_URL, ApiError, apiClient } from '@/shared/api-client/client';
import { FEED_ROUTE } from '@/features/feed/api/feed';

/**
 * Document access control (Update 2). An author can mark a file "on request":
 * readers then ask for it, the owner approves or declines, and an approved
 * reader downloads through a 30-minute link (a PDF arrives watermarked with
 * their @username).
 *
 *   GET  /api/feed/:postId/attachments/:id/access            status
 *   POST /api/feed/:postId/attachments/:id/access-requests   ask
 *   POST /api/feed/:postId/attachments/:id/download-token    { downloadUrl }
 *   PATCH /api/posts/:postId/attachments/:id/access          owner: open | on_request
 *   GET  /api/document-access/requests?status&limit&cursor   owner inbox
 *   POST /api/document-access/requests/:id/approve|reject|revoke
 */

export type AttachmentAccess = 'open' | 'on_request';
export type AccessRequestStatus = 'pending' | 'approved' | 'rejected' | 'revoked';
export type AccessDecision = 'approve' | 'reject' | 'revoke';

export interface AccessRequest {
  id: string;
  status: AccessRequestStatus;
  createdAt: string;
  decidedAt: string | null;
  /** After a decline or withdrawal: when the reader may ask again. */
  canRequestAgainAt: string | null;
}

export interface AccessStatus {
  access: AttachmentAccess;
  isManager: boolean;
  request: AccessRequest | null;
}

export interface InboxItem extends AccessRequest {
  post: { id: string; title: string | null };
  attachment: { id: string; fileName: string };
  requester: { id: string; displayName: string; username: string | null; avatarUrl: string | null };
}

export interface InboxPage {
  requests: InboxItem[];
  nextCursor: string | null;
}

const STATUSES = new Set<AccessRequestStatus>(['pending', 'approved', 'rejected', 'revoked']);
const str = (v: unknown): string | null => (typeof v === 'string' ? v : null);
const shapeError = () => new ApiError('The server answered in a shape this screen does not understand.');

/** Reads an attachment's `access` leniently: anything but on_request is open (older servers send none). */
export const parseAccess = (raw: unknown): AttachmentAccess => (raw === 'on_request' ? 'on_request' : 'open');

export function parseRequest(raw: unknown): AccessRequest | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  const id = str(r['id']);
  const createdAt = str(r['createdAt']);
  if (!id || !createdAt || !STATUSES.has(r['status'] as AccessRequestStatus)) return null;
  return {
    id,
    status: r['status'] as AccessRequestStatus,
    createdAt,
    decidedAt: str(r['decidedAt']),
    canRequestAgainAt: str(r['canRequestAgainAt']),
  };
}

function parseInboxItem(raw: unknown): InboxItem | null {
  const base = parseRequest(raw);
  if (!base) return null;
  const r = raw as Record<string, unknown>;
  const post = r['post'] as Record<string, unknown> | null;
  const attachment = r['attachment'] as Record<string, unknown> | null;
  const requester = r['requester'] as Record<string, unknown> | null;
  if (!post || !attachment || !requester) return null;
  const postId = str(post['id']);
  const attachmentId = str(attachment['id']);
  const fileName = str(attachment['fileName']);
  const requesterId = str(requester['id']);
  const displayName = str(requester['displayName']);
  if (!postId || !attachmentId || !fileName || !requesterId || !displayName) return null;
  return {
    ...base,
    post: { id: postId, title: str(post['title']) },
    attachment: { id: attachmentId, fileName },
    requester: {
      id: requesterId,
      displayName,
      username: str(requester['username']),
      avatarUrl: str(requester['avatarUrl']),
    },
  };
}

const fileRoute = (postId: string, attachmentId: string) => `${FEED_ROUTE}/${postId}/attachments/${attachmentId}`;

export async function fetchAccessStatus(postId: string, attachmentId: string): Promise<AccessStatus> {
  const { data } = await apiClient.get(`${fileRoute(postId, attachmentId)}/access`);
  const r = (data ?? {}) as Record<string, unknown>;
  return {
    access: parseAccess(r['access']),
    isManager: r['isManager'] === true,
    request: r['request'] ? parseRequest(r['request']) : null,
  };
}

export async function requestAccess(postId: string, attachmentId: string): Promise<AccessRequest> {
  const { data } = await apiClient.post(`${fileRoute(postId, attachmentId)}/access-requests`);
  const request = parseRequest((data as { request?: unknown } | null)?.request);
  if (!request) throw shapeError();
  return request;
}

/** A 30-minute download link, absolute so it can be opened in a new tab (the session cookie goes with it). */
export async function fetchDownloadLink(postId: string, attachmentId: string): Promise<{ url: string; expiresAt: string }> {
  const { data } = await apiClient.post(`${fileRoute(postId, attachmentId)}/download-token`);
  const r = (data ?? {}) as Record<string, unknown>;
  const path = str(r['downloadUrl']);
  const expiresAt = str(r['expiresAt']);
  if (!path || !path.startsWith('/api/documents/download?') || !expiresAt) throw shapeError();
  return { url: `${API_BASE_URL}${path}`, expiresAt };
}

export async function setAttachmentAccess(postId: string, attachmentId: string, access: AttachmentAccess): Promise<AttachmentAccess> {
  const { data } = await apiClient.patch(`/api/posts/${postId}/attachments/${attachmentId}/access`, { access });
  return parseAccess((data as { attachment?: { access?: unknown } } | null)?.attachment?.access);
}

export async function fetchAccessInbox(
  status: AccessRequestStatus,
  cursor?: string | null,
): Promise<InboxPage> {
  const params: Record<string, string> = { status, limit: '20' };
  if (cursor) params['cursor'] = cursor;
  const { data } = await apiClient.get('/api/document-access/requests', { params });
  const r = (data ?? {}) as Record<string, unknown>;
  const list = Array.isArray(r['requests']) ? r['requests'] : [];
  return {
    requests: list.map(parseInboxItem).filter((x): x is InboxItem => x !== null),
    nextCursor: str(r['nextCursor']),
  };
}

export async function decideAccessRequest(requestId: string, decision: AccessDecision): Promise<AccessRequest> {
  const { data } = await apiClient.post(`/api/document-access/requests/${requestId}/${decision}`);
  const request = parseRequest((data as { request?: unknown } | null)?.request);
  if (!request) throw shapeError();
  return request;
}
