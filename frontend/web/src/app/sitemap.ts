import type { MetadataRoute } from 'next';

import { INDEXABLE, SITE_URL } from '@/shared/utils/site';

/** The pages anyone may visit. Signed-in screens are left out on purpose. */
const PUBLIC_PATHS = ['/', '/signup', '/login', '/org/signup', '/org/login', '/privacy', '/terms'];

/** /sitemap.xml: public pages only, and only when the production site URL is configured. */
export default function sitemap(): MetadataRoute.Sitemap {
  const base = SITE_URL;
  if (!INDEXABLE || !base) return [];
  return PUBLIC_PATHS.map((path) => ({ url: new URL(path, base).toString() }));
}
