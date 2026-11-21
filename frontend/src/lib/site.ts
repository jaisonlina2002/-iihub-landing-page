import type { Metadata } from 'next';

/**
 * Site-wide facts used by page titles, social previews, the footer and the 404
 * page. Nothing here is invented: the public URL and the contact details come
 * from the environment, and anything not set is simply left out.
 *
 *   NEXT_PUBLIC_SITE_URL       the public address of the web app, e.g. https://i2hub.in.
 *                              Unset means no canonical URLs and no sitemap.
 *   NEXT_PUBLIC_APP_ENV        only "production" lets search engines index public pages;
 *                              development and staging are always noindex.
 *   NEXT_PUBLIC_CONTACT_EMAIL  the public contact address shown in the footer (optional).
 *   NEXT_PUBLIC_CONTACT_PHONE  the public contact number shown in the footer (optional),
 *                              in international form, e.g. +919876543210.
 */
export const SITE_NAME = 'I2HUB';
export const SITE_FULL_NAME = 'Indian Innovators Hub';
export const SITE_TITLE = `${SITE_NAME} - ${SITE_FULL_NAME}`;
export const SITE_DESCRIPTION =
  'One platform for students, researchers, mentors, companies and universities to share work, find opportunities and collaborate.';

const rawSiteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/+$/, '') ?? '';

/** The public origin, or null when it is not configured. */
export const SITE_URL: URL | null = (() => {
  if (!rawSiteUrl) return null;
  try {
    return new URL(rawSiteUrl);
  } catch {
    return null;
  }
})();

/** Search engines may index public pages only on the production build. */
export const INDEXABLE = process.env.NEXT_PUBLIC_APP_ENV === 'production';

const contactPhone = process.env.NEXT_PUBLIC_CONTACT_PHONE?.trim().replace(/[^\d+]/g, '') ?? '';

/** Public contact details, each present only when configured. */
export const SITE_CONTACT = {
  email: process.env.NEXT_PUBLIC_CONTACT_EMAIL?.trim() || '',
  phone: /^\+\d{8,15}$/.test(contactPhone) ? contactPhone : '',
};

/** "© 2026 I2HUB" with the current year, so it never goes stale. */
export function copyrightLine(now: Date = new Date()): string {
  return `© ${now.getFullYear()} ${SITE_NAME}`;
}

/** Keeps a page out of search results (signed-in screens, one-time links). */
export const NOINDEX: Metadata['robots'] = { index: false, follow: false };

/**
 * Metadata for a page anyone may visit: its title and description, a canonical
 * URL when the site URL is configured, and matching social previews.
 */
export function publicPageMetadata(path: string, title: string, description: string): Metadata {
  return {
    title,
    description,
    // Set explicitly so a public page inside a private section (/org/login under /org) is indexable.
    robots: INDEXABLE ? { index: true, follow: true } : NOINDEX,
    alternates: SITE_URL ? { canonical: path } : undefined,
    openGraph: {
      title: `${title} | ${SITE_NAME}`,
      description,
      url: SITE_URL ? path : undefined,
      siteName: SITE_TITLE,
      type: 'website',
    },
    twitter: { card: 'summary', title: `${title} | ${SITE_NAME}`, description },
  };
}

/** Metadata for a signed-in or one-time page: a clear title, never indexed. */
export function privatePageMetadata(title: string, description?: string): Metadata {
  return { title, description, robots: NOINDEX };
}
