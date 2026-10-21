/**
 * Post-authentication destination.
 *
 * The authentication task owns `/signup`, `/login` and `/otp` only. The
 * dashboard itself is the existing prototype at
 * https://indianinnovatorshub.in/ - a separate, already-built site that both
 * account types land on after signing up or signing in.
 *
 * Kept in one module so the target can be swapped (e.g. back to an internal
 * route) by editing a single line.
 */
export const PROTOTYPE_DASHBOARD_URL = 'https://indianinnovatorshub.in/';

/**
 * Leaves our app for the prototype.
 *
 * Deliberately `window.location.assign` and NOT `next/navigation`'s
 * `router.push` - the router only accepts internal paths, so an absolute
 * `https://...` would be treated as a path and resolve to a 404.
 *
 * A full page load is correct here: it is a cross-origin jump to a different
 * application, so there is no client-side state worth preserving.
 */
export function goToPrototypeDashboard(): void {
  window.location.assign(PROTOTYPE_DASHBOARD_URL);
}
