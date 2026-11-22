import { privatePageMetadata } from '@/shared/utils/site';

/** Signed-in or one-time page: a clear tab title, kept out of search results. */
export const metadata = privatePageMetadata('Create a post');

export default function CreateLayout({ children }: { children: React.ReactNode }) {
  return children;
}
