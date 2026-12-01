import type { Metadata } from 'next';

export const SITE_NAME = 'I2HUB';
export const SITE_FULL_NAME = 'Indian Innovators Hub';
export const SITE_TITLE = `${SITE_NAME} - ${SITE_FULL_NAME}`;
export const SITE_DESCRIPTION =
  'One platform for students, researchers, mentors, companies and universities to share work, find opportunities and collaborate.';

export const SITE_CONTACT = { email: '', phone: '' };

export const NOINDEX: Metadata['robots'] = { index: false, follow: false };

export function copyrightLine(now: Date = new Date()): string {
  return `© ${now.getFullYear()} ${SITE_NAME}`;
}
