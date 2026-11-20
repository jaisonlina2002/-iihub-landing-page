'use client';

import AuthAnimation from './AuthAnimation';
import ThemedIllustration from './ThemedIllustration';

/**
 * Single switch between the two visuals used across every auth screen.
 *
 * `false` (default) keeps the original Lottie animations untouched.
 * `true` swaps in the theme-matched SVG illustration.
 *
 * It lives here rather than in each page so flipping it changes `/signup`
 * and `/login` together, and reverting it is a one-line change.
 */
export const USE_THemed_ILLUSTRATION = false;

/** The animation names `AuthAnimation` can load from `/public`. */
export type AuthVisualAnimation =
  | 'login'
  | 'profile'
  | 'email'
  | 'security'
  | 'organization'
  | 'login';

export interface AuthVisualProps {
  /** Which Lottie to load when `USE_THemed_ILLUSTRATION` is `false`. */
  animation: AuthVisualAnimation;
}

/**
 * Renders the visual panel's content.
 *
 * Both branches occupy the same 250px box, so switching between them cannot
 * shift the form, the heading above it, or anything else on the page.
 */
export default function AuthVisual({ animation }: AuthVisualProps) {
  return USE_THemed_ILLUSTRATION ? (
    <ThemedIllustration />
  ) : (
    <AuthAnimation animation={animation} />
  );
}