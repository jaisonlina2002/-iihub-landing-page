import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

import { Logger } from '@nestjs/common';

import { parsePublicImagePath } from './media-layout';

export const MEDIA_URL_SIGNER = 'MEDIA_URL_SIGNER';

/**
 * Image links that expire.
 *
 * The database keeps the plain link of an image
 * (https://media.../profile-photos/3f/a8/<id>/1/480.webp). Every API response
 * that carries one is signed on the way out (SignMediaUrlsInterceptor):
 *
 *   https://media.../profile-photos/3f/a8/<id>/1/480.webp?e=1763460000&s=<signature>
 *
 * The media host asks the API to check the signature before serving the file
 * (Caddy forward_auth -> GET /media/verify). A copied link therefore stops
 * working within two hours, and a link without a valid signature is refused.
 * Who may receive a link at all is decided by the API's normal rules (a
 * private profile's cover is never put in another person's response).
 *
 * Expiry is rounded up to the hour, so the same image has the same link for up
 * to an hour and browsers can still cache it.
 */
export class MediaUrlSigner {
  constructor(
    private readonly baseUrl: string,
    private readonly secret: Buffer,
    /** A link stays valid for at least this long after it is handed out. */
    private readonly minValiditySeconds = 3600,
    private readonly windowSeconds = 3600,
  ) {}

  private get base(): string {
    return this.baseUrl.replace(/\/+$/, '');
  }

  private signature(path: string, expiry: number): string {
    return createHmac('sha256', this.secret).update(`${path}|${expiry}`).digest('base64url');
  }

  /** The URL path after the base, when `url` is one of our image links; else null. */
  private imagePath(url: string): string | null {
    if (!url.startsWith(`${this.base}/`)) return null;
    const path = url.slice(this.base.length + 1).split('?')[0];
    return parsePublicImagePath(path) ? path : null;
  }

  /** True for a link to one of our images (signed or not). */
  isImageUrl(url: string): boolean {
    return this.imagePath(url) !== null;
  }

  /** The plain link to store: any signature removed. Other values are returned unchanged. */
  canonical(url: string): string {
    const path = this.imagePath(url);
    return path ? `${this.base}/${path}` : url;
  }

  /** Adds an expiring signature. Anything that is not one of our image links is returned unchanged. */
  sign(url: string, now = Date.now()): string {
    const path = this.imagePath(url);
    if (!path) return url;
    const nowSeconds = Math.floor(now / 1000);
    const expiry = Math.ceil((nowSeconds + this.minValiditySeconds) / this.windowSeconds) * this.windowSeconds;
    return `${this.base}/${path}?e=${expiry}&s=${this.signature(path, expiry)}`;
  }

  /**
   * Checks a request URI as the media host received it:
   * "/profile-photos/3f/a8/<id>/1/480.webp?e=...&s=..." (an optional leading
   * "/media" is allowed for the API's own development route).
   */
  verify(requestUri: string, now = Date.now()): boolean {
    const [rawPath, query = ''] = requestUri.split('?');
    const path = rawPath.replace(/^\/(media\/)?/, '');
    if (!parsePublicImagePath(path)) return false;
    const params = new URLSearchParams(query);
    const expiry = Number(params.get('e'));
    const given = params.get('s') ?? '';
    if (!Number.isInteger(expiry) || expiry * 1000 < now) return false;
    // Refuse far-future expiries, so a stolen secret-less link cannot be minted
    // and a leaked signature cannot outlive the window by much.
    if (expiry * 1000 > now + (this.minValiditySeconds + this.windowSeconds + 60) * 1000) return false;
    const expected = Buffer.from(this.signature(path, expiry));
    const actual = Buffer.from(given);
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  }
}

/**
 * MEDIA_URL_SECRET: at least 32 characters (openssl rand -hex 32). Without it,
 * development and tests use a fixed key; staging and production must set it,
 * and are given an unguessable per-process key otherwise (links then break on
 * restart, which is loud, but never forgeable).
 */
export function mediaUrlSecretFrom(env: NodeJS.ProcessEnv): Buffer {
  const secret = (env.MEDIA_URL_SECRET ?? '').trim();
  if (secret.length >= 32) return Buffer.from(secret);
  const appEnv = (env.APP_ENV ?? env.NODE_ENV ?? '').trim().toLowerCase();
  if (appEnv === 'development' || appEnv === 'test' || appEnv === '') {
    return createHash('sha256').update('i2hub-dev-only-media-url-secret').digest();
  }
  new Logger('MediaUrlSigner').error('MEDIA_URL_SECRET is not set: image links will stop working on every restart.');
  return createHash('sha256').update(`${process.pid}-${Date.now()}-${Math.random()}`).digest();
}
