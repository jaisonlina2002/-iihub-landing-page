import { privatePageMetadata } from '@/shared/utils/site';

/** Signed-in or one-time page: a clear tab title, kept out of search results. */
export const metadata = privatePageMetadata('Confirm your Google sign-up');

export default function GoogleConfirmLayout({ children }: { children: React.ReactNode }) {
  return children;
}
