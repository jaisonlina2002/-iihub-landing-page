/**
 * When a session is ended from somewhere else - Terminate in Settings on another
 * device, "Sign out of all devices", a password reset, or a 4th sign-in pushing
 * this one out - the server sends `session:ended` over the live socket. This
 * browser then leaves for the sign-in page at once instead of showing a screen
 * that fails on the next click.
 *
 * A sign-out started HERE also ends this session, and the server announces that
 * too; `markSigningOut` stops that echo from replacing the ordinary sign-out with
 * the "signed out from another device" message.
 */

/** The event the API's socket gateway sends to the ended session's sockets. */
export const SESSION_ENDED_EVENT = 'session:ended';

/** The sign-in page with the "signed out from another device" banner. */
export const SIGNED_OUT_ELSEWHERE_PATH = '/login?error=signed_out';

let signingOut = false;

/** Call before this browser signs itself out. */
export function markSigningOut(): void {
  signingOut = true;
}

/** Handles `session:ended`: a full page load, so no signed-in state survives in memory. */
export function handleSessionEnded(): void {
  if (signingOut || typeof window === 'undefined') return;
  window.location.replace(SIGNED_OUT_ELSEWHERE_PATH);
}
