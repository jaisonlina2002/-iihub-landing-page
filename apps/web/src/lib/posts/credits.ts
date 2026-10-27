import { apiClient } from '@/lib/api/client';

/**
 * Credit pre-flight, read by the create-post screen before a person writes or
 * publishes.
 *
 * CONTRACT (M2-5-PST-02, proposed — confirm the shape when the backend lands):
 *   GET /api/posts/preflight            (session cookie identifies the
 *                                        account and its ownership side)
 *   200 {
 *     "credits":    2,     // current balance for this account side
 *     "postCost":   1,     // cost of publishing one post now
 *     "canPublish": true   // server's own decision, never computed here
 *   }
 *
 * The server is the only authority on the balance (M2-5-PST-04B): this module
 * never adds, subtracts or caches credits, it only reports what the API said.
 * While the endpoint does not exist yet every failure resolves to
 * `unknown`, so screens render without credit information and nothing
 * is ever blocked because the API is missing.
 */

export const POSTS_PREFLIGHT_ROUTE = '/api/posts/preflight';

export interface CreditSummary {
  credits: number;
  postCost: number;
  /** The server's own decision — mirror it, never re-derive it. */
  canPublish: boolean;
}

export type CreditState =
  | { status: 'ready'; summary: CreditSummary }
  | { status: 'unknown' };

/**
 * Validates whatever the API returned. Anything missing, non-numeric, negative
 * or fractional means the contract is not what was agreed, and the screen gets
 * `unknown` instead of guessed numbers.
 */
export function parseCreditSummary(data: unknown): CreditSummary | null {
  if (typeof data !== 'object' || data === null) return null;
  const raw = data as Record<string, unknown>;
  const int = (v: unknown): number | null =>
    typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : null;
  const credits = int(raw['credits']);
  const postCost = int(raw['postCost']);
  if (credits === null || postCost === null) return null;
  const canPublish = raw['canPublish'];
  if (typeof canPublish !== 'boolean') return null;
  return { credits, postCost, canPublish };
}

/**
 * Asks the API for the current credit state. Network failures, 404s while the
 * posts service is not built, and contract mismatches all land on
 * `unknown`.
 */
export async function fetchCreditState(
  url: string = POSTS_PREFLIGHT_ROUTE,
): Promise<CreditState> {
  try {
    const response = await apiClient.get(url);
    const summary = parseCreditSummary(response.data);
    return summary ? { status: 'ready', summary } : { status: 'unknown' };
  } catch {
    return { status: 'unknown' };
  }
}

/**
 * The top-up route Product approved (M2-5-PST-04B). Until it is approved this
 * stays unset and the screens must say "Top up is coming soon" instead of
 * guessing where the button goes.
 */
export function topUpRoute(): string | null {
  const raw = process.env.NEXT_PUBLIC_TOPUP_ROUTE?.trim();
  return raw ? raw : null;
}

/** Choice for the composer footer, derived from the server's answer only. */
export function creditUi(state: CreditState): {
  /** Show any credit row at all. False while the API is silent. */
  show: boolean;
  /** Server says publishing is not allowed right now. */
  blocked: boolean;
  /** Balance ran dry, so top-up is the reason rather than a server refusal. */
  zero: boolean;
  note: string;
} {
  if (state.status !== 'ready' || !state.summary.canPublish) {
    return state.status === 'ready'
      ? {
          show: true,
          blocked: true,
          zero: state.summary.credits === 0,
          note: `Publishing is not available right now (${state.summary.credits} credit${state.summary.credits === 1 ? '' : 's'} · costs ${state.summary.postCost}).`,
        }
      : { show: false, blocked: false, zero: false, note: '' };
  }
  const { credits, postCost } = state.summary;
  return {
    show: true,
    blocked: false,
    zero: false,
    note: `You have ${credits} credit${credits === 1 ? '' : 's'} and publishing costs ${postCost}.`,
  };
}
