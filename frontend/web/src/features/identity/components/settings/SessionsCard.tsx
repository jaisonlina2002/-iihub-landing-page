'use client';

import { useRouter } from 'next/navigation';
import { Laptop, LogOut, Monitor, MonitorSmartphone, ShieldAlert, Smartphone, Tablet, TriangleAlert, type LucideIcon } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';

import {
  fetchLoginActivity,
  fetchSessions,
  SESSION_POLICY,
  signOutOtherSessions,
  signOutSession,
  type SessionView,
  type SignInEvent,
} from '@/features/identity/api/loginActivity';
import { getErrorMessage } from '@/shared/api-client/client';
import { signOutOrg } from '@/features/organization/api/orgProfile';
import { formatDateTime } from '@/shared/utils/preferences';
import MoreMenu from '@/shared/ui/MoreMenu';
import { SettingsRowsSkeleton } from '@/shared/layout/PageSkeletons';
import { rowButton } from '@/features/identity/components/settings/SettingsCard';

/**
 * Active sessions (M2-6-12D) as a table: Device, Location, Signed in, Last active.
 * On a phone the last columns fold into the device cell.
 *
 * Every device signed in, this one first and marked Current. Each row's "⋯" menu
 * has Terminate in red (on this device that is an ordinary sign-out) and, for the other
 * devices, "This wasn't me", which signs that device out and takes the person to
 * Password & Security. "Sign out of all devices" in the header asks once because
 * it signs this device out too. Then the recent sign-ins as a compact one-line log, a failed
 * attempt marked in red.
 *
 * The place is the city the server works out from each SHORTENED network (never a
 * full address; nothing extra is stored), falling back to the network itself. The
 * DB-IP credit its CC BY 4.0 licence asks for is in the privacy notice. Dates follow
 * the person's date, time and time-zone settings.
 */

const ROW = 'flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-primary-soft px-4 py-3.5';
const DANGER_BUTTON =
  'inline-flex min-h-[40px] shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-danger px-4 text-sm font-bold text-white transition-colors hover:bg-danger/90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-danger disabled:cursor-not-allowed disabled:opacity-60';

const when = (iso: string | null | undefined) => formatDateTime(iso) || 'unknown';

/** Where a device is: the city when the server knows it (network in the tooltip), else the shortened network, else Unknown. */
function Place({ location, maskedIp }: { location?: string | null; maskedIp: string | null }) {
  if (location) return <span title={maskedIp ? `${maskedIp} network` : undefined}>{location}</span>;
  return <span>{maskedIp ? `${maskedIp} network` : 'Unknown'}</span>;
}

const TH = 'px-3 pb-2.5 font-semibold first:pl-0 last:pr-0';
const TD = 'px-3 py-3 align-middle first:pl-0 last:pr-0';

/** The kind of device, from its own name ("Safari on iPhone", "Chrome on Windows"). */
export function deviceIcon(device: string | null | undefined): LucideIcon {
  const name = device ?? '';
  if (/ipad|tablet/i.test(name)) return Tablet;
  if (/iphone|android|mobile/i.test(name)) return Smartphone;
  if (/mac ?os|macintosh|chromeos|chrome os/i.test(name)) return Laptop;
  if (/windows|linux|ubuntu/i.test(name)) return Monitor;
  return MonitorSmartphone;
}


function DeviceIcon({ device }: { device: string | null | undefined }) {
  const Icon = deviceIcon(device);
  return <Icon aria-hidden="true" className="h-4 w-4 shrink-0 text-muted" strokeWidth={1.8} />;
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
    router.replace('/login');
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

  /**
   * "This wasn't me": end that device at once, then take the person to Password &
   * Security, because whoever signed in there may know the password.
   */
  const secureAccount = async (session: SessionView) => {
    setBusy(session.id);
    setError(null);
    try {
      await signOutSession(session.id);
      setNotice(`Signed out of ${session.device}. Change your password now so they can't sign in again.`);
      await load();
      document.getElementById('password-security')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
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
          <table aria-label="Devices signed in" className="mt-4 w-full table-fixed border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-line text-[13px] font-semibold text-muted">
                <th scope="col" className={`${TH} w-[40%] sm:w-[30%]`}>Device</th>
                <th scope="col" className={`${TH} hidden sm:table-cell`}>Location</th>
                <th scope="col" className={`${TH} hidden md:table-cell`}>Signed in</th>
                <th scope="col" className={`${TH} hidden sm:table-cell`}>Last active</th>
                <th scope="col" className={`${TH} w-[56px] text-right`}>
                  <span className="sr-only">Options</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {ordered.map((session) => (
                <tr key={session.id} className="border-b border-line-soft last:border-0">
                  <td className={TD}>
                    <div className="flex min-w-0 items-center gap-2">
                      <DeviceIcon device={session.device} />
                      <span className="truncate font-medium text-ink" title={session.device}>
                        {session.device}
                      </span>
                      {session.current ? (
                        <span className="shrink-0 rounded-full bg-primary-soft px-2 py-0.5 text-[11px] font-semibold text-primary">Current</span>
                      ) : null}
                    </div>
                    {/* Phones: the columns below fold into the device cell. */}
                    <p className="mt-0.5 truncate text-[13px] text-muted sm:hidden">
                      <Place location={session.location} maskedIp={session.maskedIp} /> ·{' '}
                      {session.current ? 'Active now' : `Last active ${when(session.lastSeenAt)}`}
                    </p>
                  </td>
                  <td className={`${TD} hidden truncate text-muted sm:table-cell`}>
                    <Place location={session.location} maskedIp={session.maskedIp} />
                  </td>
                  <td className={`${TD} hidden text-muted md:table-cell`}>{when(session.createdAt)}</td>
                  <td className={`${TD} hidden text-muted sm:table-cell`}>
                    {session.current ? (
                      <span className="inline-flex items-center gap-1.5 font-medium text-success">
                        <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-success" />
                        Active now
                      </span>
                    ) : (
                      when(session.lastSeenAt)
                    )}
                  </td>
                  <td className={`${TD} text-right`}>
                    <div className="inline-flex">
                      <MoreMenu
                        label={session.current ? 'Options for this device' : `Options for ${session.device}`}
                        size="sm"
                        items={
                          session.current
                            ? [{ label: 'Terminate', icon: <LogOut className="h-4 w-4" aria-hidden="true" />, danger: true, onSelect: () => void endOne(session) }]
                            : [
                                {
                                  label: "This wasn't me",
                                  icon: <ShieldAlert className="h-4 w-4" aria-hidden="true" />,
                                  onSelect: () => void secureAccount(session),
                                },
                                { label: 'Terminate', icon: <LogOut className="h-4 w-4" aria-hidden="true" />, danger: true, onSelect: () => void endOne(session) },
                              ]
                        }
                      />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        <p className="mt-3 text-[13px] text-muted">
          Sessions end after {SESSION_POLICY.idleMinutes} minutes of inactivity or {SESSION_POLICY.lifetimeDays} days. New sign-ins are emailed to
          you.{' '}
          <a href="#password-security" className="font-semibold text-primary hover:underline">
            Change password
          </a>
        </p>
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
          <ul aria-label="Recent sign-ins" className="mt-2 divide-y divide-line-soft text-sm">
            {history.map((event) => {
              const failed = event.result === 'failure';
              return (
                <li key={event.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 py-2.5">
                  <p className="min-w-0 truncate">
                    {failed ? <span className="font-semibold text-danger">Failed sign-in · </span> : null}
                    <span className={failed ? 'text-danger' : 'font-medium text-ink'}>{event.device || 'Unknown device'}</span>
                    <span className="text-muted">
                      {' · '}
                      <Place location={event.location} maskedIp={event.maskedIp} />
                    </span>
                  </p>
                  <span className="shrink-0 text-[13px] text-muted">{when(event.at)}</span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
