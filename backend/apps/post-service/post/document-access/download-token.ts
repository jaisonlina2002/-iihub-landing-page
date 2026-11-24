import { createHmac, hkdfSync, timingSafeEqual } from 'node:crypto';

/**
 * A short-lived, signed permission to download one attachment, for one person,
 * under one request. HMAC-SHA256 over a compact JSON payload, base64url.
 *
 * The token is not a bearer credential on its own: the download route also
 * needs the session of the same person, and re-checks that the request is
 * still approved. A token copied out of a URL or log is therefore useless to
 * anyone else, and revoking a request stops downloads at once.
 */
export interface DownloadTokenClaims {
  /** attachment id */
  a: string;
  /** user id the token was issued to */
  u: string;
  /** access request id ('owner' for a manager's own download) */
  r: string;
  /** expiry, unix seconds */
  exp: number;
}

const VERSION = 'v1';

/**
 * The signing key. DOCUMENT_TOKEN_SECRET when set; otherwise a key derived
 * from JWT_SECRET with HKDF under a label of its own, so the two kinds of
 * token can never be confused and no new secret is needed to boot.
 */
export function documentTokenKey(documentSecret: string | undefined, jwtSecret: string | undefined): Buffer {
  if (documentSecret) return Buffer.from(documentSecret, 'utf8');
  if (!jwtSecret) {
    throw new Error('DOCUMENT_TOKEN_SECRET or JWT_SECRET must be set to sign document download tokens.');
  }
  return Buffer.from(hkdfSync('sha256', jwtSecret, 'iihub', 'document-download-token/v1', 32));
}

function mac(key: Buffer, body: string): string {
  return createHmac('sha256', key).update(`${VERSION}.${body}`).digest('base64url');
}

export function signDownloadToken(key: Buffer, claims: DownloadTokenClaims): string {
  const body = Buffer.from(JSON.stringify(claims)).toString('base64url');
  return `${VERSION}.${body}.${mac(key, body)}`;
}

/** The claims when the token is genuine and unexpired; otherwise null. */
export function verifyDownloadToken(key: Buffer, token: string, nowSeconds: number): DownloadTokenClaims | null {
  if (typeof token !== 'string' || token.length > 1024) return null;
  const [version, body, signature] = token.split('.');
  if (version !== VERSION || !body || !signature) return null;

  const expected = Buffer.from(mac(key, body));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;

  let claims: unknown;
  try {
    claims = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  const c = claims as Partial<DownloadTokenClaims>;
  if (
    typeof c.a !== 'string' ||
    typeof c.u !== 'string' ||
    typeof c.r !== 'string' ||
    typeof c.exp !== 'number' ||
    !Number.isFinite(c.exp)
  ) {
    return null;
  }
  if (c.exp <= nowSeconds) return null;
  return { a: c.a, u: c.u, r: c.r, exp: c.exp };
}
