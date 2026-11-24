import { privatePageMetadata } from '@/shared/utils/site';

/** Signed-in page: a clear tab title, kept out of search results. */
export const metadata = privatePageMetadata('My institutions');

export default function MyInstitutionsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
