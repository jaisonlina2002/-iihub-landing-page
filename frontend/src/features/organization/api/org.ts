/**
 * Internal API client for the ORGANISATION track (M2-4-12).
 *
 * Kept separate from `api/auth.ts` because the two tracks answer with
 * different shapes and refuse for different reasons - a wrong-portal 403 and
 * a duplicate-domain 409 have no meaning on the member portal.
 *
 * STRICT RULE: this module may only call our own backend. The CPass
 * messaging vendor must NEVER be contacted from the browser - those
 * credentials live on the backend. `buildOrgUrl()` enforces that at runtime.
 *
 * BACKEND STATUS: all three routes exist and are covered by the backend's
 * org-sign-up.http.spec.ts and org-lifecycle.http.spec.ts. Failures still
 * reject so the forms show the sanitised message rather than crashing.
 */

import {
  NETWORK_ERROR_MESSAGE,
  sanitizeOrgLoginError,
  sanitizeOrgSignupError,
  type OrgConflict,
  type OrgLoginFailure,
} from '../../../shared/validation/org';

import { API_BASE_URL } from '../../../shared/api-client/client';

/** The organisation types the form submits. Mirrors the dropdown. */
export type OrgTypeValue =
  | 'startup'
  | 'sme'
  | 'enterprise'
  | 'college'
  | 'research_institute'
  | 'government'
  | 'ngo'
  | 'other';

/**
 * `POST /api/auth/org/register`.
 *
 * `email` rather than `workEmail`: the server names the field `email`, the
 * same as the member register DTO, so the screen maps its label across at
 * the boundary - exactly as `LoginForm` maps `identifier` onto `email`.
 */
export interface OrgRegisterPayload {
  organisationName: string;
  organisationType: OrgTypeValue;
  contactPersonName: string;
  designation: string;
  email: string;
  mobile: string;
  /** Absolute, after `normaliseWebsite()` - a bare domain is not sent. */
  website?: string;
  password: string;
  acceptTerms: boolean;
}

/**
 * `POST /api/auth/org/login`.
 *
 * `email` carries whatever the person typed - an official address OR a
 * username. The field is called `email` because that is what the server's
 * login DTO declares today; see docs/api/backend-changes.md §5.1 for the
 * rename the member track is already waiting on.
 */
export interface OrgLoginPayload {
  email: string;
  password: string;
}

/** `GET /api/auth/org/domain-status?domain=` - the duplicate-domain probe. */
export interface OrgDomainStatus {
  /** True when another organisation already owns this domain. */
  registered: boolean;
}

/** The body every organisation endpoint answers with today. */
export interface OrgApiResponse {
  message: string;
  [key: string]: unknown;
}

/**
 * A failure that is always safe to display: `message` has already been
 * through a sanitizer. `status` exists for flow logic and is never rendered
 * directly.
 */
export class OrgApiError extends Error {
  readonly status?: number;
  /** For a 409 only: which uniqueness rule was broken. */
  readonly conflict?: OrgConflict;

  constructor(
    message: string,
    options: { status?: number; conflict?: OrgConflict } = {}
  ) {
    super(message);
    this.name = 'OrgApiError';
    this.status = options.status;
    this.conflict = options.conflict;
  }
}

/**
 * Sorts a 409 into one of three fixed reasons. Only the kind is taken from
 * the body, by keyword; the server's own text is never shown or kept.
 */
async function readConflict(response: Response): Promise<OrgConflict> {
  try {
    const body: unknown = await response.clone().json();
    const raw = (body as { message?: unknown }).message;
    const text = (Array.isArray(raw) ? raw.join(' ') : String(raw ?? '')).toLowerCase();
    if (text.includes('domain')) return 'domain';
    if (text.includes('mobile') || text.includes('phone')) return 'mobile';
    if (text.includes('email')) return 'email';
  } catch {
    // Unreadable body: fall through to the long-standing default.
  }
  return 'domain';
}

/** The only paths this module is allowed to call. */
const ORG_ROUTES = {
  register: '/api/auth/org/register',
  login: '/api/auth/org/login',
  domainStatus: '/api/auth/org/domain-status',
} as const;

type OrgRoute = keyof typeof ORG_ROUTES;

/**
 * Builds the absolute URL and refuses anything that is not one of our own
 * `/api/auth/org/*` routes - the guard that keeps the "internal endpoints
 * only" rule true at runtime, not just in a comment.
 */
function buildOrgUrl(route: OrgRoute): string {
  const path = ORG_ROUTES[route];

  if (!path.startsWith('/api/auth/org/')) {
    // Developer error: keep the wording generic so no route can leak.
    throw new OrgApiError('Something went wrong. Please try again.');
  }

  return `${API_BASE_URL}${path}`;
}

/** Returns the parsed body, or `{ message: '' }` when there is none. */
async function readBody(response: Response): Promise<OrgApiResponse> {
  const text = await response.text();
  if (!text) return { message: '' };

  try {
    const parsed = JSON.parse(text) as Record<string, unknown>;
    const message = typeof parsed.message === 'string' ? parsed.message : '';

    return { ...parsed, message };
  } catch {
    return { message: '' };
  }
}

/** POSTs JSON to one internal organisation route and returns its body. */
async function postJson(
  route: OrgRoute,
  payload: unknown
): Promise<OrgApiResponse> {
  let response: Response;

  try {
    response = await fetch(buildOrgUrl(route), {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      // Session is an httpOnly cookie - without credentials the browser
      // would drop the Set-Cookie (cross-origin :3000 -> :4000).
      credentials: 'include',
      body: JSON.stringify(payload),
    });
  } catch {
    // fetch only rejects on network / CORS failures. The browser's own
    // message can name the host we tried to reach, so it is discarded.
    throw new OrgApiError(NETWORK_ERROR_MESSAGE);
  }

  if (!response.ok) {
    // The status alone picks the wording - the body is never read, so a
    // stack trace or SQL error in it cannot reach the UI.
    const conflict = response.status === 409 ? await readConflict(response) : undefined;
    throw new OrgApiError(sanitizeOrgSignupError({ status: response.status, conflict }), {
      status: response.status,
      conflict,
    });
  }

  return readBody(response);
}

/**
 * Registers an organisation - `POST /api/auth/org/register`.
 *
 * Failures are sanitised by `sanitizeOrgSignupError`, so a `409` arrives at
 * the form as the duplicate-domain refusal and nothing else.
 */
export async function registerOrganisation(
  payload: OrgRegisterPayload
): Promise<OrgApiResponse> {
  return postJson('register', payload);
}

/**
 * Signs an organisation administrator in - `POST /api/auth/org/login`.
 *
 * Deliberately NOT routed through `postJson`: a wrong-portal `403` is not a
 * generic failure but a fork in the flow, so it is sanitised with
 * `sanitizeOrgLoginError`, which returns the `kind` the form needs in order
 * to show the link to `/login`.
 */
export async function loginOrganisation(
  payload: OrgLoginPayload
): Promise<OrgApiResponse> {
  let response: Response;

  try {
    response = await fetch(buildOrgUrl('login'), {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      credentials: 'include',
      body: JSON.stringify(payload),
    });
  } catch {
    throw new OrgApiError(NETWORK_ERROR_MESSAGE);
  }

  if (!response.ok) {
    const failure: OrgLoginFailure = sanitizeOrgLoginError(response);

    throw new OrgApiError(failure.message, { status: response.status });
  }

  return readBody(response);
}

/**
 * Asks whether a domain is already claimed - `GET /api/auth/org/domain-status`.
 *
 * Used for a friendly early warning while the person types, NOT as the
 * authority: only the register call's `409` may refuse them. A probe can be
 * stale or unreachable, and refusing on it alone would either block a real
 * organisation or wave a duplicate through.
 */
export async function getOrgDomainStatus(
  domain: string
): Promise<OrgDomainStatus> {
  const url = `${buildOrgUrl('domainStatus')}?domain=${encodeURIComponent(domain)}`;

  let response: Response;

  try {
    response = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      credentials: 'include',
    });
  } catch {
    // A probe that cannot be reached is "unknown", never "taken".
    return { registered: false };
  }

  if (!response.ok) return { registered: false };

  const body = await readBody(response);

  return { registered: body.registered === true };
}
