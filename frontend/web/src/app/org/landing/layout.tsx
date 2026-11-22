import { privatePageMetadata } from '@/shared/utils/site';

/** Signed-in or one-time page: a clear tab title, kept out of search results. */
export const metadata = privatePageMetadata('Your organisation page');

export default function OrgLandingLayout({ children }: { children: React.ReactNode }) {
  return children;
}
