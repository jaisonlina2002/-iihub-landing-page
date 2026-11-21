import { ApiError, apiClient, getErrorMessage } from '@/shared/api-client/client';
import { GENERIC_MESSAGE } from '@/shared/api-client/user-message';

/**
 * Credit check, read by the create-post screen before a person writes or
 * publishes (M2-5-PST-04). All credit calls for the web app go through THIS
 * module and nothing else, so that swapping the resource when the posts
 * service lands is a one-line change in one file.
 *
 * CONTRACT (M2-5-PST-02, confirmed against the backend: takes NO query parameters, any returns 400):
 *   GET /api/posts/credits/check             (session cookie identifies the account
 *                                     AND the ownership side it is acting on)
 *   200 {
 *     "accountType":  "individual" | "organization" | "institution",
 *     "balance":      3,   // credit balance for THAT side, never another one
 *     "canPublish":   true // server's own decision, never computed here
 *   }
 *
 * The server is the only authority on the balance (M2-5-PST-04B): this module
 * never adds, subtracts or caches credits, it only reports what the API said,
 * and anything it cannot understand lands on a non-ready state so screens
 * never block on guessed numbers.
 */

/** Reads the switch (named to avoid looking like a React hook). */
function realEndpointEnabled(): boolean {
  return process.env.NEXT_PUBLIC_USE_REAL_CREDIT_CHECK === '1';
}

export const POSTS_CREDIT_CHECK_ROUTE = '/api/posts/credits/check';

export type AccountType = 'individual' | 'organization' | 'institution';

/**
 * The credit check's answer, exactly as the contract spells it. `accountType` is
 * the server's view of whose balance this is, so an Individual writer and an
 * Organization poster each read their own figure and never mix them.
 */
export interface CreditSummary {
  accountType: AccountType;
  balance: number;
  /** The server's own decision — mirror it, never re-derive it. */
  canPublish: boolean;
}

/**
 * Every state the screen may need to render, spelled out one by one so
 * loading, general failure, session expiry and network failure never share
 * one shape. Failures are never treated as blockable - the composer stays
 * usable while credit information cannot be fetched.
 */
export type CreditState =
  | { status: 'loading' }
  /** The endpoint answered and passed validation. */
  | { status: 'ready'; summary: CreditSummary }
  /** 401: the session has ended; the person must sign in again. */
  | { status: 'expired' }
  /** The request never reached the API, or timed out. */
  | { status: 'unreachable'; message: string }
  /** The API answered with another failure (500 and so on). */
  | { status: 'error'; message: string }
  /** The endpoint is not built yet (404) or its answer made no sense. */
  | { status: 'unknown' };

/** Dev-only stand-in so development and tests never need a live API. */
async function mockedCreditCheck(): Promise<CreditState> {
  // An unset (or unparseable) var must not read as an EMPTY wallet — that was
  // the "ledger holds 5 credits, publish refused" false negative. The
  // stand-in ledger holds the prototype's 5 credits until a session sets its
  // own number; an explicit number is honoured as-is (0 stays 0, negatives
  // clamp to 0).
  const raw = process.env.NEXT_PUBLIC_MOCK_CREDIT_BALANCE?.trim();
  const parsed = raw ? Number(raw) : Number.NaN;
  const balance = Number.isInteger(parsed) ? (parsed >= 0 ? parsed : 0) : 5;
  const summary: CreditSummary = {
    accountType: 'individual',
    balance,
    canPublish: balance > 0,
  };
  // A short delay keeps the loading state real in dev; tests are instant.
  const delay = process.env.NODE_ENV === 'development' ? 200 : 0;
  if (delay > 0) await new Promise((resolve) => setTimeout(resolve, delay));
  return { status: 'ready', summary };
}

/**
 * Asks the API for the current credit state and classifies the answer. When
 * {@link USE_REAL_ENDPOINT} is on, network failures (401/404/timeouts and so
 * on) map onto the distinct states above; nothing is invented and nothing is
 * silently swallowed.
 */
export async function fetchCreditState(
  url: string = POSTS_CREDIT_CHECK_ROUTE,
): Promise<CreditState> {
  // The mock exists only while building (dev and tests). In production the
  // switch is honest: no endpoint agreed yet means the screen gets `unknown`,
  // never a fake balance.
  if (!realEndpointEnabled()) {
    return process.env.NODE_ENV === 'production'
      ? { status: 'unknown' }
      : mockedCreditCheck();
  }
  try {
    const response = await apiClient.get(url);
    const summary = parseCreditSummary(response.data);
    return summary ? { status: 'ready', summary } : { status: 'unknown' };
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.status === 401) return { status: 'expired' };
      if (error.status === 404) return { status: 'unknown' };
      if (error.status === undefined) {
        return { status: 'unreachable', message: getErrorMessage(error) };
      }
      return { status: 'error', message: getErrorMessage(error) };
    }
    return { status: 'unreachable', message: GENERIC_MESSAGE };
  }
}

/**
 * Validates whatever the API returned. Anything missing, non-numeric, negative
 * or fractional means the contract is not what was agreed, and the screen gets
 * `unknown` instead of guessed numbers.
 */
export function parseCreditSummary(data: unknown): CreditSummary | null {
  if (typeof data !== 'object' || data === null) return null;
  const raw = data as Record<string, unknown>;
  const accountType = raw['accountType'];
  if (accountType !== 'individual' && accountType !== 'organization' && accountType !== 'institution') return null;
  const balance =
    typeof raw['balance'] === 'number' &&
    Number.isInteger(raw['balance']) &&
    raw['balance'] >= 0
      ? raw['balance']
      : null;
  if (balance === null) return null;
  const canPublish = raw['canPublish'];
  if (typeof canPublish !== 'boolean') return null;
  return { accountType, balance, canPublish };
}

/**
 * The top-up route, whichever route Product approves, read from the
 * environment. Until it is approved this stays unset and the screens must say
 * "Top up is coming soon" instead of guessing where the button goes.
 */
export function topUpRoute(): string | null {
  const raw = process.env.NEXT_PUBLIC_TOPUP_ROUTE?.trim();
  return raw ? raw : null;
}

/** Side the balance belongs to, in words for the screen. */
export function accountTypeName(summary: CreditSummary): string {
  if (summary.accountType === 'organization') return 'Organization';
  if (summary.accountType === 'institution') return 'Institution';
  return 'Individual';
}

/** Choice for the composer footer, derived from the server's answer only. */
export function creditUi(state: CreditState): {
  /** Show any credit row at all. False while the API is silent or loading. */
  show: boolean;
  /** Server says the credit action is not possible right now. */
  blocked: boolean;
  /** Balance ran dry, so top-up is the reason rather than a server refusal. */
  zero: boolean;
  note: string;
  /** Whose balance this is, once the server has said. */
  accountType: string | null;
} {
  if (state.status !== 'ready') {
    return { show: false, blocked: false, zero: false, note: '', accountType: null };
  }
  const { balance, canPublish } = state.summary;
  const side = accountTypeName(state.summary);
  if (!canPublish) {
    return {
      show: true,
      blocked: true,
      zero: balance === 0,
      note:
        balance === 0
          ? `You are out of credits (${side} balance: 0).`
          : `You cannot publish right now. Your ${side.toLowerCase()} balance is ${balance} credits.`,
      accountType: side,
    };
  }
  return {
    show: true,
    blocked: false,
    zero: false,
    note: `${side} balance: ${balance} credit${balance === 1 ? '' : 's'}.`,
    accountType: side,
  };
}
