import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';

import { NOINDEX, SITE_NAME, copyrightLine } from '@/shared/utils/site';

export const metadata: Metadata = {
  title: 'Page not found',
  description: `The page you were looking for is not on ${SITE_NAME}.`,
  robots: NOINDEX,
};

const FOCUS =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600';
const BUTTON = `inline-flex min-h-[48px] items-center justify-center whitespace-nowrap rounded-xl px-6 text-sm font-semibold transition-colors duration-200 ${FOCUS}`;

/**
 * Shown for any address that does not match a page (and for notFound() calls).
 * Next sends it with HTTP 404. Plain words, a way home, no technical detail.
 */
export default function NotFound() {
  return (
    <div className="flex min-h-dvh flex-col bg-slate-50 text-slate-900">
      <header className="px-5 pt-6 sm:px-8">
        <Link href="/" aria-label={`${SITE_NAME} home`} className={`inline-block rounded ${FOCUS}`}>
          <Image src="/iihub-wordmark-dark.png" alt="" width={145} height={40} priority className="h-9 w-auto" />
        </Link>
      </header>

      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col items-center justify-center px-5 py-16 text-center">
        <p className="font-heading text-6xl font-extrabold tracking-tight text-indigo-600 sm:text-7xl">404</p>
        <h1 className="mt-4 font-heading text-2xl font-bold tracking-tight sm:text-3xl">Page not found</h1>
        <p className="mt-3 text-base text-slate-600">
          The page you were looking for does not exist or has moved. Check the address, or go back to {SITE_NAME}.
        </p>
        <div className="mt-8 flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
          <Link href="/" className={`${BUTTON} bg-indigo-600 text-white shadow-lg shadow-indigo-600/25 hover:bg-indigo-700`}>
            Go to home
          </Link>
          <Link
            href="/feed"
            className={`${BUTTON} border border-slate-300 bg-white text-slate-800 hover:border-slate-400 hover:bg-slate-50`}
          >
            Open your feed
          </Link>
        </div>
      </main>

      <footer className="px-5 pb-6 text-center text-xs text-slate-500 sm:px-8">
        <span suppressHydrationWarning>{copyrightLine()}</span>
        <span aria-hidden="true"> · </span>
        <Link href="/privacy" className={`rounded hover:text-slate-800 ${FOCUS}`}>
          Privacy
        </Link>
        <span aria-hidden="true"> · </span>
        <Link href="/terms" className={`rounded hover:text-slate-800 ${FOCUS}`}>
          Terms
        </Link>
      </footer>
    </div>
  );
}
