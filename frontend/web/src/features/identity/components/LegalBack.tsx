'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

const link =
  'inline-flex min-h-[44px] items-center rounded font-semibold text-orange-700 underline-offset-4 hover:text-orange-800 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange focus-visible:ring-offset-2';

/**
 * The way back from a legal page.
 *
 * The sign-up forms open Terms and Privacy in a new tab (rel="opener") so the
 * form, and everything typed into it, stays where it was. Back then closes
 * this tab and returns to the form's tab. If the page was opened in the same
 * tab, Back returns to the page the person came from; with neither, a link to
 * sign-up is shown.
 */
export default function LegalBack({
  fallbackHref = '/signup',
}: {
  fallbackHref?: string;
}) {
  const router = useRouter();
  const [mode, setMode] = useState<'close' | 'history' | 'link'>('link');

  useEffect(() => {
    if (window.opener) setMode('close');
    else if (
      window.history.length > 1 &&
      document.referrer.startsWith(window.location.origin)
    )
      setMode('history');
  }, []);

  if (mode === 'link') {
    return (
      <Link href={fallbackHref} className={link}>
        &larr; Go to sign up
      </Link>
    );
  }

  return (
    <button
      type="button"
      onClick={() => {
        if (mode === 'history') return router.back();
        try {
          window.opener?.focus();
        } catch {
          // the opener is gone or cross-origin; closing still works
        }
        window.close();
      }}
      className={`cursor-pointer ${link}`}
    >
      &larr; Back
    </button>
  );
}
