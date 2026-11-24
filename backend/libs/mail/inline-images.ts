import type { ConfigService } from '@nestjs/config';

/** One picture that travels inside the email. `cid` is what the HTML calls it (`<img src="cid:logo">`). */
export interface InlineImage {
  cid: string;
  file_cache_key: string;
}

/**
 * The inline pictures an email needs. The HTML refers to each picture as `cid:<name>`; Zoho CPaaS
 * wants the picture's File Cache key for that name, which lives in the environment as
 * CPASS_INLINE_IMAGES = {"logo":"<key>","check":"<key>", ...}. Only the pictures this email uses are sent.
 * `missing` lists names the email uses that have no key, so the caller can say so in the log.
 */
export function inlineImagesFor(html: string, config: Pick<ConfigService, 'get'>): { images: InlineImage[]; missing: string[] } {
  const used = [...new Set([...html.matchAll(/src="cid:([a-z_]+)"/g)].map((m) => m[1]))];
  let keys: Record<string, unknown> = {};
  try {
    const parsed: unknown = JSON.parse(config.get<string>('CPASS_INLINE_IMAGES') ?? '{}');
    if (parsed && typeof parsed === 'object') keys = parsed as Record<string, unknown>;
  } catch {
    // A broken value is treated as "no keys": the email still goes out, just without pictures.
  }
  const images: InlineImage[] = [];
  const missing: string[] = [];
  for (const cid of used) {
    const key = keys[cid];
    if (typeof key === 'string' && key) images.push({ cid, file_cache_key: key });
    else missing.push(cid);
  }
  return { images, missing };
}
