import { privatePageMetadata } from '@/shared/utils/site';

/** Signed-in or one-time page: a clear tab title, kept out of search results. */
export const metadata = privatePageMetadata('Edit your page');

export default function OrgProfileSetupLayout({ children }: { children: React.ReactNode }) {
  return children;
}
