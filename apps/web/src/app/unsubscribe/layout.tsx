import { privatePageMetadata } from '@/lib/site';

/** Signed-in or one-time page: a clear tab title, kept out of search results. */
export const metadata = privatePageMetadata('Email preferences');

export default function UnsubscribeLayout({ children }: { children: React.ReactNode }) {
  return children;
}
