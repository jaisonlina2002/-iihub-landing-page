import { ApiError, apiClient } from '@/shared/api-client/client';
import { FEED_ROUTE, type NdaState } from '@/features/feed/api/feed';

/**
 * NDA gating (objective #5). A post whose IP status is "Ready for patent"
 * or "Patented" keeps its body and files out of every feed response until
 * the reader signs the NDA and the post's owner approves it.
 *
 *   POST /api/feed/:postId/nda            sign (idempotent) -> { state }
 *   GET  /api/nda/requests?status&limit&cursor   owner inbox
 *   POST /api/nda/requests/:id/approve|revoke    owner decision -> { state }
 *
 * The reader's state for a post rides on the feed's own responses
 * (`gated` / `ndaState`), so there is no status route to keep in step; this
 * module only mutates and reads the owner's inbox.
 */

export type NdaStatus = 'pending' | 'approved' | 'revoked';

export interface NdaInboxItem {
  id: string;
  status: NdaStatus;
  /** The full name the reader typed on the signature line. */
  signature: string;
  createdAt: string;
  decidedAt: string | null;
  post: { id: string; title: string | null };
  signer: { id: string; displayName: string; username: string | null; avatarUrl: string | null };
}

export interface NdaInboxPage {
  requests: NdaInboxItem[];
  nextCursor: string | null;
}

const STATUSES: ReadonlySet<string> = new Set(['pending', 'approved', 'revoked']);
const str = (v: unknown): string | null => (typeof v === 'string' ? v : null);
const shapeError = () => new ApiError('The server answered in a shape this screen does not understand.');

function parseInboxItem(raw: unknown): NdaInboxItem | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  const id = str(r['id']);
  const createdAt = str(r['createdAt']);
  if (!id || !createdAt || !STATUSES.has(r['status'] as string)) return null;
  const post = r['post'] as Record<string, unknown> | null;
  const signer = r['signer'] as Record<string, unknown> | null;
  if (!post || !signer) return null;
  const postId = str(post['id']);
  const signerId = str(signer['id']);
  const displayName = str(signer['displayName']);
  if (!postId || !signerId || !displayName) return null;
  return {
    id,
    status: r['status'] as NdaStatus,
    signature: str(r['signature']) ?? '',
    createdAt,
    decidedAt: str(r['decidedAt']),
    post: { id: postId, title: str(post['title']) },
    signer: {
      id: signerId,
      displayName,
      username: str(signer['username']),
      avatarUrl: str(signer['avatarUrl']),
    },
  };
}

/** The viewer's state after signing: `pending` unless already approved. */
export async function signNda(postId: string, signature: string): Promise<NdaState> {
  const { data } = await apiClient.post(`${FEED_ROUTE}/${postId}/nda`, { signature });
  const state = str((data as { state?: unknown } | null)?.state);
  if (state === 'pending' || state === 'approved' || state === 'revoked') return state;
  if (state === 'none' || state === 'owner') return state;
  throw shapeError();
}

/** Signings for every account the caller manages, newest first. */
export async function fetchNdaInbox(
  status: NdaStatus,
  cursor?: string | null,
): Promise<NdaInboxPage> {
  const params: Record<string, string> = { status, limit: '20' };
  if (cursor) params['cursor'] = cursor;
  const { data } = await apiClient.get('/api/nda/requests', { params });
  const r = (data ?? {}) as Record<string, unknown>;
  const list = Array.isArray(r['requests']) ? r['requests'] : [];
  return {
    requests: list.map(parseInboxItem).filter((x): x is NdaInboxItem => x !== null),
    nextCursor: str(r['nextCursor']),
  };
}

/** The owner approves a signing or withdraws an approval. */
export async function decideNda(
  agreementId: string,
  decision: 'approve' | 'revoke',
): Promise<NdaState> {
  const { data } = await apiClient.post(`/api/nda/requests/${agreementId}/${decision}`);
  const state = str((data as { state?: unknown } | null)?.state);
  if (state === 'pending' || state === 'approved' || state === 'revoked' || state === 'none' || state === 'owner') {
    return state;
  }
  throw shapeError();
}
