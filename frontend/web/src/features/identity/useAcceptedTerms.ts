'use client';

import { useEffect, useRef } from 'react';

/**
 * Terms acceptance handoff. The sign-up forms open the legal pages in a new
 * tab, so accepting there has to tick the checkbox in the form that opened it.
 * The same flag also covers the case where the legal page was opened in the
 * same tab and the person navigates back to the form.
 */
const MESSAGE_TYPE = 'i2hub:terms-accepted';
const STORAGE_KEY = 'i2hub.termsAcceptedAt';

/** Called by the Terms page's Accept action. */
export function acceptTermsAndReturn() {
  try {
    window.opener?.postMessage({ type: MESSAGE_TYPE }, window.location.origin);
    window.opener?.focus();
  } catch {
    // The opener is gone or cross-origin; the flag below still works on return.
  }
  try {
    sessionStorage.setItem(STORAGE_KEY, String(Date.now()));
  } catch {
    // Storage can be disabled; the opener message above is enough in that case.
  }
}

/** Ticks the sign-up form's Terms checkbox when acceptance arrives. */
export function useAcceptedTerms(onAccept: () => void) {
  const callback = useRef(onAccept);
  callback.current = onAccept;

  useEffect(() => {
    let done = false;
    const accept = () => {
      if (done) return;
      done = true;
      callback.current();
    };

    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (event.data?.type !== MESSAGE_TYPE) return;
      accept();
    };

    const onStorage = () => {
      try {
        if (sessionStorage.getItem(STORAGE_KEY)) {
          sessionStorage.removeItem(STORAGE_KEY);
          accept();
        }
      } catch {
        // Ignore storage failures; the message path covers the opener tab.
      }
    };

    window.addEventListener('message', onMessage);
    window.addEventListener('storage', onStorage);
    onStorage();
    return () => {
      window.removeEventListener('message', onMessage);
      window.removeEventListener('storage', onStorage);
    };
  }, []);
}
