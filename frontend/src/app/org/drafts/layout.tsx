import { privatePageMetadata } from '@/lib/site';

/** Signed-in or one-time page: a clear tab title, kept out of search results. */
export const metadata = privatePageMetadata('Drafts');

export default function OrgDraftsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
