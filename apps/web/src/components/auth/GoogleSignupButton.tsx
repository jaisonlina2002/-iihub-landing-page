'use client';

import { useState } from 'react';

/**
 * "Continue with Google" placeholder.
 *
 * The real flow is M2-4-07 (Google sign-in, due Oct 16). Until that lands the
 * button must still be visible - testers need to see it exists - but must not
 * navigate anywhere, so it announces itself politely instead.
 *
 * When M2-4-07 ships, replace `handleClick` with the redirect to the server's
 * Google authorisation endpoint. Nothing else in this component changes.
 */
export default function GoogleSignupButton() {
  const [showNotice, setShowNotice] = useState(false);

  function handleClick() {
    setShowNotice(true);
  }

  return (
    <div className="space-y-3">
      <button
        type="button"
        onClick={handleClick}
        className="flex w-full items-center justify-center gap-3 rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-slate-700 shadow-sm transition-all hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 active:scale-[0.99]"
      >
        <svg
          className="h-4 w-4"
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <path
            fill="#4285F4"
            d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.27-4.74 3.27-8.1z"
          />
          <path
            fill="#34A853"
            d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23z"
          />
          <path
            fill="#FBBC05"
            d="M5.84 14.1A6.6 6.6 0 0 1 5.5 12c0-.73.13-1.44.34-2.1V7.06H2.18a11 11 0 0 0 0 9.88l3.66-2.84z"
          />
          <path
            fill="#EA4335"
            d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1A11 11 0 0 0 2.18 7.06l3.66 2.84C6.71 7.31 9.14 5.38 12 5.38z"
          />
        </svg>
        Continue with Google
      </button>

      {/* Polite, dismissible notice. role="status" (not alert) so screen
          readers announce it without interrupting the form. */}
      {showNotice && (
        <div
          role="status"
          className="flex items-start justify-between gap-3 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2.5 text-sm text-indigo-800"
        >
          <p>
            <span className="font-semibold">Coming soon in Sprint 6.</span>{' '}
            Google sign-in arrives on 16 Oct.
          </p>
          <button
            type="button"
            onClick={() => setShowNotice(false)}
            aria-label="Dismiss Google sign-in notice"
            className="shrink-0 rounded-md px-1.5 py-0.5 text-indigo-500 hover:bg-indigo-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            ✕
          </button>
        </div>
      )}
    </div>
  );
} 