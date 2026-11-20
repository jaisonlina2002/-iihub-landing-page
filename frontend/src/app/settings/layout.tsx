import { privatePageMetadata } from '@/lib/site';

/** Signed-in or one-time page: a clear tab title, kept out of search results. */
export const metadata = privatePageMetadata('Settings & privacy');

export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
