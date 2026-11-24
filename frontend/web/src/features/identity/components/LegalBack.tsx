'use client';

import { useEffect, useState } from 'react';
import BackButton from '@/shared/ui/BackButton';

const link =
  'rounded font-semibold text-orange-700 underline-offset-4 hover:text-orange-800 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange focus-visible:ring-offset-2';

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
  const [hasOpener, setHasOpener] = useState(false);

  useEffect(() => {
    if (typeof window !== 'undefined' && window.opener) setHasOpener(true);
  }, []);

  if (hasOpener) {
    return (
      <button
        type="button"
        onClick={() => {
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

  return <BackButton fallback={fallbackHref} />;
}

