import { CallHandler, ExecutionContext, Inject, Injectable, NestInterceptor, StreamableFile } from '@nestjs/common';
import { map, type Observable } from 'rxjs';

import { MEDIA_URL_SIGNER, MediaUrlSigner } from './media-url-signer';

const MAX_DEPTH = 12;

/**
 * Copies a JSON-like value with every one of our image links signed. Plain
 * objects and arrays are copied; anything else (streams, files, buffers,
 * dates, class instances) is returned untouched. Shared by HTTP responses
 * (SignMediaUrlsInterceptor) and live socket messages (NotificationsGateway),
 * so no channel can hand out a link that never expires.
 */
export function signMediaUrlsIn(signer: MediaUrlSigner, value: unknown, depth = 0): unknown {
  if (typeof value === 'string') return signer.sign(value);
  if (value === null || typeof value !== 'object' || depth > MAX_DEPTH) return value;
  if (value instanceof StreamableFile || Buffer.isBuffer(value) || value instanceof Date) return value;
  if (Array.isArray(value)) return value.map((item) => signMediaUrlsIn(signer, item, depth + 1));
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) return value;
  const copy: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    copy[key] = signMediaUrlsIn(signer, item, depth + 1);
  }
  return copy;
}

/**
 * Signs every one of our image links in every JSON response, in one place, so
 * no endpoint can hand out a link that never expires. Plain objects and arrays
 * are copied with signed strings; anything else (streams, files, buffers,
 * dates, class instances) is passed through untouched.
 */
@Injectable()
export class SignMediaUrlsInterceptor implements NestInterceptor {
  constructor(@Inject(MEDIA_URL_SIGNER) private readonly signer: MediaUrlSigner) {}

  intercept(_context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(map((body) => signMediaUrlsIn(this.signer, body)));
  }
}
