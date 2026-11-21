import { ApiError, apiClient, getErrorMessage } from '@/shared/api-client/client';
import { GENERIC_MESSAGE } from '@/shared/api-client/user-message';

/**
 * Wallet history, the read-only balance screen (M2-5-PST-04B). Credits are
 * granted by hand by the team for now, so this module ONLY reads: there is no
 * add-credits call here and there must never be one until online payment
 * lands. Everything the API returns is validated before a screen renders it;
 * anything unrecognisable becomes `unknown` rather than a guessed number.
 *
 * CONTRACT (M2-5-PST-02):
 *   GET /api/posts/credits/history?limit=&offset=
 *   200 {
 *     "accountType": "individual" | "organization" | "institution",
 *     "balance":     2,
 *     "total":       12,   // entries for this account, across all pages
 *     "entries": [{ "id": uuid, "amount": -1, "reason": "publish",
 *                   "postId": uuid|null, "postTitle": string|null,
 *                   "createdAt": ISO string }]
 *   }
 *   401 when the session has ended. limit<=0 serves one row; limit>50 is
 *   capped at 50; a non-numeric limit is a 400 (never sent by this module).
 */

export const WALLET_HISTORY_ROUTE = '/api/posts/credits/history';

export type AccountType = 'individual' | 'organization' | 'institution';

/** One ledger row as the API promises it. createdBy is deliberately absent. */
export interface WalletEntry {
  id: string;
  amount: number;
  reason: string;
  postId: string | null;
  postTitle: string | null;
  createdAt: string;
}

export interface WalletPage {
  accountType: AccountType;
  balance: number;
  /** Entries for this account in total, so "load more" knows when to stop. */
  total: number;
  entries: WalletEntry[];
}

/**
 * Every state the wallet may render, one by one, like the credit check:
 * loading, ready, expired session, unreachable API, server error, unknown.
 */
export type WalletState =
  | { status: 'loading' }
  | { status: 'ready'; page: WalletPage }
  | { status: 'expired' }
  | { status: 'unreachable'; message: string }
  | { status: 'error'; message: string }
  | { status: 'unknown' };

function isAccountType(value: unknown): value is AccountType {
  return value === 'individual' || value === 'organization' || value === 'institution';
}

/** Validates one entry; anything missing or mistyped rejects the whole page. */
function parseEntry(raw: unknown): WalletEntry | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r['id'] !== 'string' || r['id'] === '') return null;
  if (typeof r['amount'] !== 'number' || !Number.isInteger(r['amount'])) return null;
  if (typeof r['reason'] !== 'string' || r['reason'] === '') return null;
  const postId = r['postId'] === null ? null : typeof r['postId'] === 'string' ? r['postId'] : undefined;
  if (postId === undefined) return null;
  const postTitle =
    r['postTitle'] === null ? null : typeof r['postTitle'] === 'string' ? r['postTitle'] : undefined;
  if (postTitle === undefined) return null;
  if (typeof r['createdAt'] !== 'string' || r['createdAt'] === '') return null;
  return { id: r['id'], amount: r['amount'], reason: r['reason'], postId, postTitle, createdAt: r['createdAt'] };
}

/**
 * Validates whatever the API returned. A non-integer or negative balance, a
 * missing total or one bad entry all mean the contract is off, and the screen
 * gets `unknown` instead of half-understood data.
 */
export function parseWalletPage(data: unknown): WalletPage | null {
  if (typeof data !== 'object' || data === null) return null;
  const raw = data as Record<string, unknown>;
  if (!isAccountType(raw['accountType'])) return null;
  const balance = raw['balance'];
  const total = raw['total'];
  if (typeof balance !== 'number' || !Number.isInteger(balance) || balance < 0) return null;
  if (typeof total !== 'number' || !Number.isInteger(total) || total < 0) return null;
  if (!Array.isArray(raw['entries'])) return null;
  const entries: WalletEntry[] = [];
  for (const item of raw['entries']) {
    const entry = parseEntry(item);
    if (!entry) return null;
    entries.push(entry);
  }
  return { accountType: raw['accountType'], balance, total, entries };
}

/**
 * Fetches one page of the ledger. Fetched through the session cookie, so the
 * server itself decides whose ledger to show — never a parameter sent here.
 */
export async function fetchWalletHistory(
  limit: number,
  offset: number,
  url: string = WALLET_HISTORY_ROUTE,
): Promise<WalletState> {
  try {
    const response = await apiClient.get(`${url}?limit=${limit}&offset=${offset}`);
    const page = parseWalletPage(response.data);
    return page ? { status: 'ready', page } : { status: 'unknown' };
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.status === 401) return { status: 'expired' };
      if (error.status === 404) return { status: 'unknown' };
      if (error.status === undefined) return { status: 'unreachable', message: getErrorMessage(error) };
      return { status: 'error', message: getErrorMessage(error) };
    }
    return { status: 'unreachable', message: GENERIC_MESSAGE };
  }
}

/** Side the balance belongs to, in words. Same wording as the credit check. */
export function walletAccountName(accountType: AccountType): string {
  if (accountType === 'organization') return 'Organization';
  if (accountType === 'institution') return 'Institution';
  return 'Individual';
}

/** What a ledger row says, in the person's language rather than the DB's. */
export function walletEntryTitle(entry: WalletEntry): string {
  switch (entry.reason) {
    case 'publish':
      return entry.postTitle ? `Published a post: ${entry.postTitle}` : 'Published a post';
    case 'top_up':
    case 'dev_seed':
      return 'Credits added';
    case 'refund':
      return 'Refund';
    case 'adjustment':
      return 'Adjustment';
    default:
      return entry.reason;
  }
}
