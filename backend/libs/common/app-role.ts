/**
 * Which part of the backend this container runs, from APP_ROLE.
 *
 * The same image runs as several containers; the role decides what each one
 * does:
 *
 *   all     (default) requests AND background work. Local development and
 *           tests: one process does everything, as before.
 *   http    requests only (core, content). No background work, so any number
 *           of copies can run behind the gateway without sending an email or
 *           an alert twice.
 *   worker  background work only (async): email, alerts and digest, image
 *           scanning, organisation fan-out and the retention sweeps. It still
 *           listens on its port for /health, but the gateway sends it no
 *           traffic.
 *
 * Every background worker asks runsBackgroundWork() before it starts its
 * timers (app-role.audit.spec.ts checks that none forgets).
 */
export const APP_ROLES = ['all', 'http', 'worker'] as const;
export type AppRole = (typeof APP_ROLES)[number];

/** The role from APP_ROLE; unset means `all`. An unknown value is a start-up error. */
export function appRole(env: NodeJS.ProcessEnv = process.env): AppRole {
  const raw = (env.APP_ROLE ?? '').trim().toLowerCase();
  if (raw === '') return 'all';
  if ((APP_ROLES as readonly string[]).includes(raw)) return raw as AppRole;
  throw new Error(`APP_ROLE must be one of ${APP_ROLES.join(', ')}; got "${env.APP_ROLE}".`);
}

/** True when this container runs the timers of the background workers. */
export function runsBackgroundWork(env: NodeJS.ProcessEnv = process.env): boolean {
  return appRole(env) !== 'http';
}
