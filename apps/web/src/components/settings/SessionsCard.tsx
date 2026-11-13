'use client';

import { useRouter } from 'next/navigation';
import { Laptop, LogIn, Monitor, MonitorSmartphone, ShieldAlert, Smartphone, Tablet, TriangleAlert, type LucideIcon } from 'lucide-react';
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
import { rowButton } from '@/components/settings/SettingsCard';

/**
 * Active sessions (M2-6-12D) in the Settings page's own form: tinted rows with a
 * white icon circle and a white pill button, as every other section.
 *
 * Every device signed in, this one first and marked Current, each with its own
 * Sign out (on this device that is an ordinary sign-out); "Sign out of all
 * devices" in the header, which asks once because it signs this device out too.
 * Then the recent sign-ins in the same rows, a failed attempt marked in red.
 *
 * The place is the city the server works out from each SHORTENED network (never a
 * full address; nothing extra is stored), falling back to the network itself; the
 * DB-IP credit its licence asks for shows whenever a city is on screen. Dates follow
 * the person's date, time and time-zone settings.
 */

const ROW = 'flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-primary-soft px-4 py-3.5';
const DANGER_BUTTON =
  'inline-flex min-h-[40px] shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-danger px-4 text-sm font-bold text-white transition-colors hover:bg-danger/90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-danger disabled:cursor-not-allowed disabled:opacity-60';

const when = (iso: string | null | undefined) => formatDateTime(iso) || 'unknown';

/** Where a device is: the city when the server knows it (network in the tooltip), else the shortened network. */
function Place({ location, maskedIp }: { location?: string | null; maskedIp: string | null }) {
  if (location) return <span title={maskedIp ? `${maskedIp} network` : undefined}>{location}</span>;
  return maskedIp ? <span>{maskedIp} network</span> : null;
}
const hasPlace = (item: { location?: string | null; maskedIp: string | null }) => Boolean(item.location || item.maskedIp);

/** The kind of device, from its own name ("Safari on iPhone", "Chrome on Windows"). */
export function deviceIcon(device: string | null | undefined): LucideIcon {
  const name = device ?? '';
  if (/ipad|tablet/i.test(name)) return Tablet;
  if (/iphone|android|mobile/i.test(name)) return Smartphone;
  if (/mac ?os|macintosh|chromeos|chrome os/i.test(name)) return Laptop;
  if (/windows|linux|ubuntu/i.test(name)) return Monitor;
  return MonitorSmartphone;
}

function IconCircle({ Icon, tone = 'brand' }: { Icon: LucideIcon; tone?: 'brand' | 'danger' }) {
  return (
    <span
      aria-hidden="true"
      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white shadow-sm ${
        tone === 'danger' ? 'text-danger' : 'text-primary'
      }`}
    >
      <Icon className="h-5 w-5" strokeWidth={1.8} />
    </span>
  );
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
  // The latest few by default; the rest on request. A failed attempt further down is still announced.
  const recent = events.slice(0, 10);
  const history = showAll ? recent : recent.slice(0, 3);
  const hiddenFailures = showAll ? 0 : recent.slice(3).filter((event) => event.result === 'failure').length;
  const showsCities = sessions.some((session) => session.location) || history.some((event) => event.location);

  return (
    <div className="space-y-7">
      <div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[15px] font-semibold text-ink">Where you&apos;re signed in</p>
            {!loading && sessions.length > 0 ? (
              <p className="text-[13px] text-muted">
                {sessions.length} of {SESSION_POLICY.maxDevices} devices
              </p>
            ) : null}
          </div>
          {!loading && sessions.length > 0 && !confirmAll ? (
            <button type="button" onClick={() => setConfirmAll(true)} disabled={busy !== null} className={rowButton}>
              Sign out of all devices
            </button>
          ) : null}
        </div>

        {confirmAll ? (
          <div role="alertdialog" aria-label="Sign out of all devices" className={`motion-reveal ${ROW} mt-3 bg-danger-soft`}>
            <p className="text-[13px] font-medium text-danger">Sign out of all devices? You&apos;ll need to sign in again here too.</p>
            <div className="flex gap-2">
              <button type="button" autoFocus onClick={() => void endAll()} disabled={busy !== null} className={DANGER_BUTTON}>
                Sign out everywhere
              </button>
              <button type="button" onClick={() => setConfirmAll(false)} disabled={busy !== null} className={rowButton}>
                Cancel
              </button>
            </div>
          </div>
        ) : null}

        {error ? (
          <p role="alert" className="motion-reveal mt-3 flex items-start gap-2 rounded-2xl border border-danger/30 bg-danger-soft px-4 py-3 text-sm font-medium text-danger">
            <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
            {error}
          </p>
        ) : null}
        {notice ? (
          <p role="status" className="motion-reveal mt-3 rounded-2xl border border-line bg-primary-soft px-4 py-3 text-sm font-medium text-primary">
            {notice}
          </p>
        ) : null}

        {loading ? (
          <SettingsRowsSkeleton label="Loading your sessions…" rows={2} />
        ) : sessions.length === 0 ? (
          <p className="mt-4 text-sm text-muted">No active sessions</p>
        ) : (
          <ul aria-label="Devices signed in" className="mt-4 space-y-2.5">
            {ordered.map((session) => (
              <li key={session.id} className={ROW}>
                <div className="flex min-w-0 items-center gap-3.5">
                  <IconCircle Icon={deviceIcon(session.device)} />
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 text-[15px] font-semibold text-ink">
                      {session.device}
                      {session.current ? (
                        <span className="rounded-full bg-primary-soft px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-primary">
                          Current
                        </span>
                      ) : null}
                    </p>
                    <p className="text-[13px] text-muted">
                      {hasPlace(session) ? (
                        <>
                          <Place location={session.location} maskedIp={session.maskedIp} />
                          {' · '}
                        </>
                      ) : null}
                      {[
                        `Signed in ${when(session.createdAt)}`,
                        session.current ? null : `Last active ${when(session.lastSeenAt)}`,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                      {session.current ? (
                        <>
                          {' · '}
                          <span className="inline-flex items-center gap-1 font-semibold text-success">
                            <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-success" />
                            Active now
                          </span>
                        </>
                      ) : null}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void endOne(session)}
                  disabled={busy !== null}
                  aria-label={session.current ? 'Sign out of this device' : `Sign out ${session.device}`}
                  className={rowButton}
                >
                  Sign out
                </button>
              </li>
            ))}
          </ul>
        )}

        <p className="mt-3 text-[13px] text-muted">
          Sessions end after {SESSION_POLICY.idleMinutes} minutes of inactivity or {SESSION_POLICY.lifetimeDays} days. New sign-ins are emailed to
          you.{' '}
          <a href="#password-security" className="font-semibold text-primary hover:underline">
            Change password
          </a>
        </p>
        {showsCities ? (
          <p className="mt-1 text-xs text-muted">
            Locations are approximate, from each device&apos;s network.{' '}
            <a
              href="https://db-ip.com"
              target="_blank"
              rel="noopener noreferrer"
              className="underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              IP geolocation by DB-IP
            </a>
          </p>
        ) : null}
      </div>

      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[15px] font-semibold text-ink">Recent sign-ins</p>
          {!loading && recent.length > 3 ? (
            <button
              type="button"
              aria-expanded={showAll}
              onClick={() => setShowAll((value) => !value)}
              className="cursor-pointer text-[13px] font-semibold text-primary hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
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
          <ul aria-label="Recent sign-ins" className="mt-4 space-y-2">
            {history.map((event) => {
              const failed = event.result === 'failure';
              return (
                <li key={event.id} className={`${ROW} py-3`}>
                  <div className="flex min-w-0 items-center gap-3.5">
                    <IconCircle Icon={failed ? ShieldAlert : event.device ? deviceIcon(event.device) : LogIn} tone={failed ? 'danger' : 'brand'} />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-ink">
                        {failed ? 'Failed sign-in' : 'Signed in'}
                        {event.device ? <span className="font-normal text-muted"> · {event.device}</span> : null}
                      </p>
                      <p className="text-[13px] text-muted">
                        {hasPlace(event) ? (
                          <>
                            <Place location={event.location} maskedIp={event.maskedIp} />
                            {' · '}
                          </>
                        ) : null}
                        {when(event.at)}
                      </p>
                    </div>
                  </div>
                  {failed ? (
                    <span className="rounded-full bg-danger-soft px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-danger">
                      Failed
                    </span>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
