'use client';

import Link from 'next/link';
import { useEffect } from 'react';

import { SITE_NAME } from '@/shared/utils/site';

const FOCUS =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600';
const BUTTON = `inline-flex min-h-[48px] items-center justify-center whitespace-nowrap rounded-xl px-6 text-sm font-semibold transition-colors duration-200 ${FOCUS}`;

/**
 * Shown when a page throws while rendering. The thrown text is a runtime
 * message ("Cannot read properties of undefined"), so it is logged for us and
 * never printed on screen - the person gets plain words and a way forward.
 */
export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // The browser console is for us, not for the person reading the page.
    console.error(error);
  }, [error]);

  return (
    <div className="flex min-h-dvh flex-col bg-slate-50 text-slate-900">
      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col items-center justify-center px-5 py-16 text-center">
        <p className="font-heading text-5xl font-extrabold tracking-tight text-indigo-600">Oops</p>
        <h1 className="mt-4 font-heading text-2xl font-bold tracking-tight sm:text-3xl">
          This page could not load
        </h1>
        <p className="mt-3 text-base text-slate-600">
          Something went wrong while showing this page. Nothing you entered was lost. Try again, or
          go back to {SITE_NAME}.
        </p>
        <div className="mt-8 flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
          <button
            type="button"
            onClick={reset}
            className={`${BUTTON} bg-indigo-600 text-white shadow-lg shadow-indigo-600/25 hover:bg-indigo-700`}
          >
            Try again
          </button>
          <Link
            href="/feed"
            className={`${BUTTON} border border-slate-300 bg-white text-slate-800 hover:border-slate-400 hover:bg-slate-50`}
          >
            Open your feed
          </Link>
        </div>
      </main>
    </div>
  );
}
