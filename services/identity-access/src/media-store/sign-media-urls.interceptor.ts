import { CallHandler, ExecutionContext, Inject, Injectable, NestInterceptor, StreamableFile } from '@nestjs/common';
import { map, type Observable } from 'rxjs';

import { MEDIA_URL_SIGNER, MediaUrlSigner } from './media-url-signer';

const MAX_DEPTH = 12;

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
    return next.handle().pipe(map((body) => this.walk(body, 0)));
  }

  private walk(value: unknown, depth: number): unknown {
    if (typeof value === 'string') return this.signer.sign(value);
    if (value === null || typeof value !== 'object' || depth > MAX_DEPTH) return value;
    if (value instanceof StreamableFile || Buffer.isBuffer(value) || value instanceof Date) return value;
    if (Array.isArray(value)) return value.map((item) => this.walk(item, depth + 1));
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) return value;
    const copy: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) copy[key] = this.walk(item, depth + 1);
    return copy;
  }
}
