'use client';

import { useSignedInRedirect } from '@/shared/session/useSignedInRedirect';

/**
 * Sends a visitor who is already signed in from the landing page to their
 * feed. Renders nothing: the landing page itself stays server-rendered and
 * shows at once. Only browsers that carry the signed-in hint ask the API, so
 * anonymous visitors make no API call at all.
 */
export default function SignedInRedirect() {
  useSignedInRedirect();
  return null;
}
