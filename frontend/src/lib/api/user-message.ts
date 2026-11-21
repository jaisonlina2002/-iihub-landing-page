/**
 * What a person reads when a request fails. Every API helper builds its error
 * text here, so no screen ever shows "API responded with 500 ... for
 * http://...", a framework message or a stack detail.
 *
 * Rules:
 * - No answer at all (offline, server down, blocked): NETWORK_MESSAGE.
 * - 5xx: SERVER_MESSAGE. The server's own text for a 5xx is never shown; it
 *   describes our internals, not something the person can act on.
 * - 4xx with a plain-language message from the server ("That username is
 *   taken", "Code expired"): that message, as the server wrote it for people.
 * - 4xx whose text looks technical, or no text: the sentence for the status.
 *
 * The technical detail is kept on the error object for logs and debugging,
 * never in `message`.
 */

export const GENERIC_MESSAGE = 'Something went wrong. Please try again.';
export const NETWORK_MESSAGE = 'We could not reach the server. Check your connection and try again.';
export const TIMEOUT_MESSAGE = 'The server is taking too long to answer. Please try again.';
export const SERVER_MESSAGE = 'Something went wrong on our side. Please try again in a moment.';

const STATUS_MESSAGES: Readonly<Record<number, string>> = {
  400: 'Please check the details you entered and try again.',
  401: 'Your session has ended. Please sign in again.',
  403: 'You do not have permission to do that.',
  404: 'We could not find what you were looking for.',
  408: TIMEOUT_MESSAGE,
  409: 'That clashes with something that already exists. Please check and try again.',
  413: 'That file is too large.',
  415: 'That type of file is not supported.',
  422: 'Please check the details you entered and try again.',
  429: 'Too many attempts. Please wait a moment and try again.',
};

/** The plain sentence for an HTTP status (or for "no answer" when undefined). */
export function statusMessage(status: number | undefined): string {
  if (status === undefined) return NETWORK_MESSAGE;
  if (status >= 500) return SERVER_MESSAGE;
  return STATUS_MESSAGES[status] ?? GENERIC_MESSAGE;
}

/**
 * Text that reads like it was written for developers, not people: URLs, the
 * words API/HTTP, framework errors, validation internals, database names,
 * code fragments.
 */
const TECHNICAL = [
  /\bapi\b/i,
  // A real address (scheme + host), not a sentence that mentions "https://".
  /\bhttps?:\/\/\w/i,
  /\blocalhost\b/i,
  /\bhttp\b/i,
  /internal server error/i,
  /\bcannot (get|post|put|patch|delete)\b/i,
  /\b(econn\w*|enotfound|etimedout|eai_again|err_\w+)\b/i,
  /status code \d{3}/i,
  /should not exist/i,
  /\bmust be (a|an) (string|number|integer|boolean|uuid|array|object|instance)\b/i,
  // No closing \b on the first group: class names run on ("PrismaClientKnownRequestError").
  /\b(prisma|postgres|mongo|typeorm|nestjs|axios)\w*/i,
  /\b(sql|redis|fetch)\b/i,
  /\b(type|reference|syntax|range)error\b/i,
  /exception/i,
  /\bstack\b/i,
  /\bundefined\b|\bnull\b|\bnan\b/i,
  /unexpected token/i,
  /[{}<>[\]`]|=>|::/,
];

/**
 * The framework's built-in wording (NestJS HTTP exceptions, the throttler and
 * class-validator). It names the error class or the field's code name rather
 * than telling the person what to do, so the status sentence is used instead.
 */
const FRAMEWORK_DEFAULTS = new Set(
  [
    'unauthorized',
    'unauthorised',
    'forbidden',
    'forbidden resource',
    'not found',
    'bad request',
    'conflict',
    'gone',
    'too many requests',
    'unprocessable entity',
    'payload too large',
    'unsupported media type',
    'request timeout',
    'method not allowed',
    'not acceptable',
    'precondition failed',
    'service unavailable',
    'bad gateway',
    'gateway timeout',
    'internal server error',
  ],
);
const FRAMEWORK_PATTERNS = [
  /^throttler/i,
  /validation failed/i,
  // class-validator: "email must be an email", "title should not be empty",
  // "each value in tags must be a string" - a code name, not a sentence.
  /^[a-z][a-zA-Z0-9_]*(\.[a-zA-Z0-9_]+)* (must|should|has to|is not)\b/,
  /^each value in\b/i,
  /^nested property\b/i,
];

/** True when `text` is a short, plain sentence that is fine to show a person. */
export function isDisplaySafe(text: unknown): text is string {
  if (typeof text !== 'string') return false;
  const trimmed = text.trim();
  if (trimmed === '' || trimmed.length > 240) return false;
  if (FRAMEWORK_DEFAULTS.has(trimmed.replace(/[.!]+$/, '').toLowerCase())) return false;
  if (FRAMEWORK_PATTERNS.some((pattern) => pattern.test(trimmed))) return false;
  return !TECHNICAL.some((pattern) => pattern.test(trimmed));
}

/** Joins a NestJS validation array into one line; keeps plain strings as they are. */
function flatten(raw: unknown, separator: string): string | undefined {
  if (typeof raw === 'string') return raw;
  if (Array.isArray(raw)) {
    const parts = raw.filter((part): part is string => typeof part === 'string');
    return parts.length > 0 ? parts.join(separator) : undefined;
  }
  return undefined;
}

/**
 * The server's message when it is safe to show for this status, otherwise
 * undefined (the caller then uses its own wording for the status).
 */
export function safeServerText(
  status: number | undefined,
  raw: unknown,
  separator = ', ',
): string | undefined {
  if (status !== undefined && status >= 500) return undefined;
  const text = flatten(raw, separator);
  return isDisplaySafe(text) ? text.trim() : undefined;
}

/** The full rule in one call: the server's safe text, else the status sentence. */
export function userMessage(status: number | undefined, raw?: unknown): string {
  return safeServerText(status, raw) ?? statusMessage(status);
}

/**
 * For screens that catch anything: the error's own message when it is a plain
 * sentence (every API helper in this app throws those), otherwise `fallback`.
 * Keeps raw browser and runtime text such as "Failed to fetch" off the screen.
 */
export function displayMessage(error: unknown, fallback: string = GENERIC_MESSAGE): string {
  return error instanceof Error && isDisplaySafe(error.message) ? error.message : fallback;
}
