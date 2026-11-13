'use client';

import { useRouter } from 'next/navigation';
import {
  CircleCheck,
  CircleX,
  Laptop,
  Monitor,
  MonitorSmartphone,
  Smartphone,
  Tablet,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';

import {
  fetchLoginActivity,
  fetchSessions,
  SESSION_POLICY,
  signOutOtherSessions,
  signOutSession,
  type SessionView,
  type SignInEvent,
} from '@/lib/api/loginActivity';
import { getErrorMessage } from '@/lib/api/client';
import { signOutOrg } from '@/lib/api/orgProfile';
import { formatDateTime } from '@/lib/preferences';
import { SettingsRowsSkeleton } from '@/components/app/PageSkeletons';

/**
 * Active sessions (M2-6-12D), laid out the way account pages on Google, GitHub and
 * LinkedIn do it: the session you are using pinned on top and marked Current, the
 * other devices as a quiet divided list with "last active" in words and a Sign out
 * on each, one "Sign out of all devices" for the whole account, and the recent
 * sign-ins as a short log in which a failed attempt stands out.
 *
 * Places are the city the server works out from each SHORTENED network (never a
 * full address; nothing extra is stored), falling back to the network itself; the
 * DB-IP credit its licence asks for shows whenever a city is on screen. Exact dates
 * follow the person's date, time and time-zone settings, in each time's tooltip.
 */

const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary';
const QUIET = `inline-flex min-h-[36px] shrink-0 cursor-pointer items-center justify-center rounded-full border border-line-strong bg-white px-3.5 text-[13px] font-semibold text-ink transition-colors hover:border-primary/40 hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-60 ${FOCUS}`;
const LINK = `cursor-pointer whitespace-nowrap rounded text-[13px] font-semibold text-primary hover:underline disabled:cursor-not-allowed disabled:opacity-50 ${FOCUS}`;
const DANGER = `inline-flex min-h-[36px] shrink-0 cursor-pointer items-center justify-center rounded-full bg-danger px-3.5 text-[13px] font-semibold text-white transition-colors hover:bg-danger/90 disabled:cursor-not-allowed disabled:opacity-60 ${FOCUS}`;

/** "just now", "5 minutes ago", "3 days ago"; the exact date is the tooltip. */
function ago(iso: string | null | undefined): string {
  const then = iso ? new Date(iso).getTime() : NaN;
  if (Number.isNaN(then)) return 'unknown';
  const minutes = Math.round((Date.now() - then) / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? '' : 's'} ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? '' : 's'} ago`;
}

function When({ iso }: { iso: string | null | undefined }) {
  return (
    <time dateTime={iso ?? undefined} title={formatDateTime(iso) || undefined}>
      {ago(iso)}
    </time>
  );
}

/** Where a device is: the city when the server knows it (network in the tooltip), else the network. */
function Place({ location, maskedIp }: { location?: string | null; maskedIp: string | null }) {
  if (location) return <span title={maskedIp ? `${maskedIp} network` : undefined}>{location}</span>;
  return maskedIp ? <span>{maskedIp} network</span> : null;
}

/** The kind of device, from its own name ("Safari on iPhone", "Chrome on Windows"). */
export function deviceIcon(device: string | null | undefined): LucideIcon {
  const name = device ?? '';
  if (/ipad|tablet/i.test(name)) return Tablet;
  if (/iphone|android|mobile/i.test(name)) return Smartphone;
  if (/mac ?os|macintosh|chromeos|chrome os/i.test(name)) return Laptop;
  if (/windows|linux|ubuntu/i.test(name)) return Monitor;
  return MonitorSmartphone;
}

export function SessionsCard() {
  const router = useRouter();
  const [sessions, setSessions] = useState<SessionView[]>([]);
  const [events, setEvents] = useState<SignInEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmAll, setConfirmAll] = useState(false);
  const [showAll, setShowAll] = useState(false);

  const load = useCallback(async () => {
    try {
      const [live, history] = await Promise.all([fetchSessions(), fetchLoginActivity()]);
      setSessions(live);
      setEvents(history);
      setError(null);
    } catch (cause) {
      setError(getErrorMessage(cause));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  /** This device: an ordinary sign-out, then the sign-in page. */
  const signOutHere = async () => {
    await signOutOrg();
    router.push('/login');
  };

  const endOne = async (session: SessionView) => {
    setBusy(session.id);
    setError(null);
    try {
      if (session.current) {
        await signOutHere();
        return;
      }
      await signOutSession(session.id);
      setNotice(`Signed out of ${session.device}`);
      await load();
    } catch (cause) {
      setError(getErrorMessage(cause));
    } finally {
      setBusy(null);
    }
  };

  const endAll = async () => {
    setBusy('all');
    setError(null);
    try {
      await signOutOtherSessions();
      await signOutHere();
    } catch (cause) {
      setError(getErrorMessage(cause));
      setBusy(null);
    }
  };

  // This device first, then the others by last activity.
  const ordered = [...sessions].sort(
    (a, b) => Number(b.current) - Number(a.current) || new Date(b.lastSeenAt).getTime() - new Date(a.lastSeenAt).getTime(),
  );
  // The latest few sign-ins by default; a failed attempt further down is still announced.
  const recent = events.slice(0, 10);
  const history = showAll ? recent : recent.slice(0, 3);
  const hiddenFailures = showAll ? 0 : recent.slice(3).filter((event) => event.result === 'failure').length;
  const showsCities = sessions.some((session) => session.location) || history.some((event) => event.location);

  return (
    <div className="space-y-8">
      <section aria-labelledby="sessions-devices">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h3 id="sessions-devices" className="text-[15px] font-semibold text-ink">
              Where you&apos;re signed in
            </h3>
            {!loading && sessions.length > 0 ? (
              <p className="text-[13px] text-muted">
                {sessions.length} of {SESSION_POLICY.maxDevices} devices
              </p>
            ) : null}
          </div>
          {!loading && sessions.length > 0 && !confirmAll ? (
            <button type="button" onClick={() => setConfirmAll(true)} disabled={busy !== null} className={QUIET}>
              Sign out of all devices
            </button>
          ) : null}
        </div>

        {confirmAll ? (
          <div
            role="alertdialog"
            aria-label="Sign out of all devices"
            className="motion-reveal mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-danger/25 bg-danger-soft px-4 py-3"
          >
            <p className="text-[13px] font-medium text-danger">Sign out of all devices? You&apos;ll need to sign in again here too.</p>
            <div className="flex gap-2">
              <button type="button" autoFocus onClick={() => void endAll()} disabled={busy !== null} className={DANGER}>
                Sign out everywhere
              </button>
              <button type="button" onClick={() => setConfirmAll(false)} disabled={busy !== null} className={QUIET}>
                Cancel
              </button>
            </div>
          </div>
        ) : null}

        {error ? (
          <p role="alert" className="motion-reveal mt-3 flex items-start gap-2 text-sm font-medium text-danger">
            <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
            {error}
          </p>
        ) : null}
        {notice ? (
          <p role="status" className="motion-reveal mt-3 text-sm text-ink">
            {notice}
          </p>
        ) : null}

        {loading ? (
          <SettingsRowsSkeleton label="Loading your sessions…" rows={2} />
        ) : sessions.length === 0 ? (
          <p className="mt-4 text-sm text-muted">No active sessions</p>
        ) : (
          <ul aria-label="Devices signed in" className="mt-4 divide-y divide-line-soft overflow-hidden rounded-2xl border border-line bg-white">
            {ordered.map((session) => {
              const Icon = deviceIcon(session.device);
              return (
                <li
                  key={session.id}
                  className={`flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3.5 ${session.current ? 'bg-primary-soft/60' : ''}`}
                >
                  <span
                    aria-hidden="true"
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${
                      session.current ? 'bg-white text-primary shadow-sm' : 'bg-line-soft text-muted'
                    }`}
                  >
                    <Icon className="h-5 w-5" strokeWidth={1.8} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-ink">
                      {session.device}
                      {session.current ? (
                        <span className="rounded-full bg-success-soft px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-success">
                          Current
                        </span>
                      ) : null}
                    </p>
                    <p className="text-[13px] text-muted">
                      {session.current ? (
                        <span className="inline-flex items-center gap-1 font-semibold text-success">
                          <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-success" />
                          Active now
                        </span>
                      ) : (
                        <>
                          Last active <When iso={session.lastSeenAt} />
                        </>
                      )}
                      {session.location || session.maskedIp ? (
                        <>
                          {' · '}
                          <Place location={session.location} maskedIp={session.maskedIp} />
                        </>
                      ) : null}
                      {' · '}Signed in <When iso={session.createdAt} />
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void endOne(session)}
                    disabled={busy !== null}
                    aria-label={session.current ? 'Sign out of this device' : `Sign out ${session.device}`}
                    className={LINK}
                  >
                    Sign out
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        <p className="mt-3 text-[13px] text-muted">
          Sessions end after {SESSION_POLICY.idleMinutes} minutes of inactivity or {SESSION_POLICY.lifetimeDays} days. Don&apos;t
          recognise a device? Sign it out and{' '}
          <a href="#password-security" className={`font-semibold text-primary hover:underline ${FOCUS}`}>
            change your password
          </a>
          .
        </p>
        {showsCities ? (
          <p className="mt-1 text-xs text-muted">
            Locations are approximate, from each device&apos;s network.{' '}
            <a href="https://db-ip.com" target="_blank" rel="noopener noreferrer" className={`underline ${FOCUS}`}>
              IP geolocation by DB-IP
            </a>
          </p>
        ) : null}
      </section>

      <section aria-labelledby="sessions-history">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 id="sessions-history" className="text-[15px] font-semibold text-ink">
            Recent sign-ins
          </h3>
          {!loading && recent.length > 3 ? (
            <button type="button" aria-expanded={showAll} onClick={() => setShowAll((value) => !value)} className={LINK}>
              {showAll ? 'Show less' : `Show all (${recent.length})`}
            </button>
          ) : null}
        </div>
        {hiddenFailures > 0 ? (
          <p className="mt-1 text-[13px] font-medium text-danger">
            {hiddenFailures} more failed attempt{hiddenFailures === 1 ? '' : 's'} below.
          </p>
        ) : null}
        {loading ? (
          <SettingsRowsSkeleton label="Loading your sign-ins…" rows={3} className="space-y-2" />
        ) : history.length === 0 ? (
          <p className="mt-4 text-sm text-muted">No sign-ins yet</p>
        ) : (
          <ol aria-label="Recent sign-ins" className="mt-3 divide-y divide-line-soft">
            {history.map((event) => {
              const failed = event.result === 'failure';
              const Icon = failed ? CircleX : CircleCheck;
              return (
                <li key={event.id} className="flex items-start gap-3 py-2.5">
                  <Icon className={`mt-0.5 h-[18px] w-[18px] shrink-0 ${failed ? 'text-danger' : 'text-success'}`} strokeWidth={2} aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-ink">
                      <span className={failed ? 'font-semibold text-danger' : 'font-semibold'}>{failed ? 'Failed sign-in' : 'Signed in'}</span>
                      {event.device ? <span className="text-muted"> · {event.device}</span> : null}
                    </p>
                    {event.location || event.maskedIp ? (
                      <p className="text-xs text-muted">
                        <Place location={event.location} maskedIp={event.maskedIp} />
                      </p>
                    ) : null}
                  </div>
                  <span className="shrink-0 text-right text-xs text-muted">
                    {failed ? <span className="mr-2 font-bold uppercase tracking-wide text-danger">Failed</span> : null}
                    <When iso={event.at} />
                  </span>
                </li>
              );
            })}
          </ol>
        )}
      </section>
    </div>
  );
}
