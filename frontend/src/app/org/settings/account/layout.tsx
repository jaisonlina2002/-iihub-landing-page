import { privatePageMetadata } from '@/lib/site';

/** Signed-in or one-time page: a clear tab title, kept out of search results. */
export const metadata = privatePageMetadata('Account settings');

export default function OrgSettingsAccountLayout({ children }: { children: React.ReactNode }) {
  return children;
}
