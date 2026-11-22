import type { MetadataRoute } from 'next';

import { INDEXABLE, SITE_URL } from '@/shared/utils/site';

/**
 * /robots.txt. Only the production build may be crawled; development and
 * staging ask every crawler to stay out. Signed-in pages are also marked
 * noindex in their own metadata, which is what actually keeps them out of
 * results (a Disallow line alone does not).
 */
export default function robots(): MetadataRoute.Robots {
  if (!INDEXABLE) return { rules: { userAgent: '*', disallow: '/' } };
  return {
    rules: { userAgent: '*', allow: '/', disallow: ['/api/'] },
    sitemap: SITE_URL ? new URL('/sitemap.xml', SITE_URL).toString() : undefined,
  };
}
