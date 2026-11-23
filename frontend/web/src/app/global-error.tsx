'use client';

import { useEffect } from 'react';

/**
 * Catches errors that escape the root layout. This must render its own
 * <html> and <body> because it replaces the layout when it is shown.
 * The thrown error is logged for us and never shown to the person.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <html lang="en">
      <body className="min-h-dvh bg-slate-50 text-slate-900 antialiased">
        <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col items-center justify-center px-5 py-16 text-center">
          <p className="text-5xl font-extrabold tracking-tight text-indigo-600">Oops</p>
          <h1 className="mt-4 text-2xl font-bold tracking-tight sm:text-3xl">
            Something went wrong
          </h1>
          <p className="mt-3 text-base text-slate-600">
            We could not show this page. Nothing you entered was lost. Try again in a moment.
          </p>
          <button
            type="button"
            onClick={reset}
            className="mt-8 inline-flex min-h-[48px] items-center justify-center rounded-xl bg-indigo-600 px-6 text-sm font-semibold text-white shadow-lg shadow-indigo-600/25 transition-colors hover:bg-indigo-700"
          >
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
