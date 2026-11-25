'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';

import { getProfileSetup } from '@/features/profile/api/profileSetup';

import { hasSignedInHint, setSignedInHint } from './signedInHint';

/** Where a signed-in account goes from the guest pages: its home feed (people and organisations alike). */
export const SIGNED_IN_HOME = '/feed';

/**
 * For guest pages (`/`, `/login`, `/signup`, `/otp`, `/org/login`,
 * `/org/signup`): sends a person who is already signed in to their feed with
 * `router.replace`, so neither Back nor an old bookmark shows a sign-in screen
 * to someone signed in.
 *
 * The API is asked only when this browser carries the signed-in hint
 * (signedInHint.ts). Anonymous visitors make no API call and see the page at
 * once. `checking` is true only while a hinted check runs or the redirect is
 * under way, so a page can show its skeleton instead of flashing the form.
 */
export function useSignedInRedirect() {
  const router = useRouter();
  // The check runs once per page, even if the router object changes identity.
  const routerRef = useRef(router);
  routerRef.current = router;
  // Read after mount: the server render and the first client render must match.
  const [state, setState] = useState<'idle' | 'checking' | 'signed-in' | 'guest'>('idle');

  useEffect(() => {
    if (!hasSignedInHint()) {
      setState('guest');
      return;
    }
    let cancelled = false;
    setState('checking');
    getProfileSetup()
      .then(() => {
        if (cancelled) return;
        setState('signed-in');
        routerRef.current.replace(SIGNED_IN_HOME);
      })
      .catch(() => {
        if (cancelled) return;
        // The session is gone: forget the hint so the next visit asks nothing.
        setSignedInHint(false);
        setState('guest');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return {
    checking: state === 'checking' || state === 'signed-in',
    signedIn: state === 'signed-in',
  };
}
