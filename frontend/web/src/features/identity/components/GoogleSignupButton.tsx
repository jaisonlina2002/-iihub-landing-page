'use client';

import { useState } from 'react';
import { API_BASE_URL } from '@/shared/api-client/client';

/** The backend route that starts the Google round trip (M2-4-07). */
export const GOOGLE_START_PATH = '/api/auth/google';

export interface GoogleSignupButtonProps {
  /**
   * How to leave for Google. Defaults to a full page load, which is what the
   * flow needs: the API answers with a 302 to Google and sets its state
   * cookie, so it must be a real navigation, not a fetch. Injectable so the
   * button can be tested without a browser.
   */
  navigate?: (url: string) => void;
  /** When true, passes `?remember=1` so the Google session keeps a 30-day idle window. */
  rememberMe?: boolean;
}

/**
 * "Continue with Google".
 *
 * Sends the browser to `GET <api>/api/auth/google`. From there the backend
 * runs the whole flow and redirects back:
 *   - signed in            -> /welcome
 *   - first time (new)     -> /google/confirm
 *   - cancelled or failed  -> /login?error=google_cancelled | google_failed
 * (see docs/api/backend-changes.md, section 2).
 */
export default function GoogleSignupButton({
  navigate = (url) => window.location.assign(url),
  rememberMe = false,
}: GoogleSignupButtonProps) {
  const [redirecting, setRedirecting] = useState(false);

  function handleClick() {
    // Guards a double click while the browser is already on its way out.
    if (redirecting) return;
    setRedirecting(true);
    // A missing API base quietly starts OAuth against the wrong host (e.g.
    // localhost on staging) and the redirect never comes back — say so.
    if (!process.env.NEXT_PUBLIC_API_URL?.trim()) {
      console.warn(
        "[auth] NEXT_PUBLIC_API_URL is not set — 'Continue with Google' starts OAuth on the default API base " +
          `(http://localhost:4000). Set NEXT_PUBLIC_API_URL to the deployed API origin so ${GOOGLE_START_PATH} can redirect back.`,
      );
    }
    const suffix = rememberMe ? '?remember=1' : '';
    navigate(`${API_BASE_URL}${GOOGLE_START_PATH}${suffix}`);
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={redirecting}
      aria-busy={redirecting}
      className="flex w-full items-center justify-center gap-3 rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-slate-700 shadow-sm transition-all hover:bg-slate-50 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-orange/40 active:scale-[0.99] disabled:cursor-wait disabled:opacity-70"
    >
      <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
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
      {redirecting ? 'Opening Google…' : 'Continue with Google'}
    </button>
  );
}
