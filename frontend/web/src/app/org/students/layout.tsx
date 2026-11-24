import { privatePageMetadata } from '@/shared/utils/site';

/** Signed-in page: a clear tab title, kept out of search results. */
export const metadata = privatePageMetadata('Students');

export default function OrgStudentsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
