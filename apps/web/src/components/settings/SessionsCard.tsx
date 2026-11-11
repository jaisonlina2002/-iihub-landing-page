'use client';

import { TriangleAlert } from 'lucide-react';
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
import { formatDateTime } from '@/lib/preferences';
import { SettingsRowsSkeleton } from '@/components/app/PageSkeletons';

/**
 * Active sessions (M2-6-12D), as account pages show them: one table of the
 * devices signed in (device, network, signed in, last active), "Current" on this
 * one, a Sign out on each of the others and one "Sign out of all other devices";
 * then the recent sign-ins in the same table form.
 *
 * The network column is the shortened network the server stores (never a full
 * address, never a guessed city); dates follow the person's own date, time and
 * time-zone settings.
 */

const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3525cd]';
const HEAD = 'px-3 py-2.5 text-left text-xs font-semibold text-[#6b7280] first:pl-0 last:pr-0';
const CELL = 'px-3 py-3 align-middle text-[13px] text-[#4b5563] first:pl-0 last:pr-0';
const LINK_BUTTON = `cursor-pointer whitespace-nowrap text-[13px] font-semibold text-[#3525cd] hover:underline disabled:cursor-not-allowed disabled:opacity-50 ${FOCUS}`;

const when = (iso: string | null | undefined) => formatDateTime(iso) || 'Unknown';
const network = (maskedIp: string | null | undefined) => maskedIp || 'Unknown';

export function SessionsCard() {
  const [sessions, setSessions] = useState<SessionView[]>([]);
  const [events, setEvents] = useState<SignInEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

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

  const endOne = async (session: SessionView) => {
    setBusy(session.id);
    setError(null);
    try {
      await signOutSession(session.id);
      setNotice(`Signed out of ${session.device}`);
      await load();
    } catch (cause) {
      setError(getErrorMessage(cause));
    } finally {
      setBusy(null);
    }
  };

  const endOthers = async () => {
    setBusy('others');
    setError(null);
    try {
      const revoked = await signOutOtherSessions();
      setNotice(revoked > 0 ? `Signed out of ${revoked} other device${revoked === 1 ? '' : 's'}` : 'No other devices were signed in');
      await load();
    } catch (cause) {
      setError(getErrorMessage(cause));
    } finally {
      setBusy(null);
    }
  };

  // This device first, then the others by last activity.
  const ordered = [...sessions].sort(
    (a, b) => Number(b.current) - Number(a.current) || new Date(b.lastSeenAt).getTime() - new Date(a.lastSeenAt).getTime(),
  );
  const others = sessions.filter((session) => !session.current).length;
  const history = events.slice(0, 10);

  return (
    <div className="space-y-8">
      <section aria-labelledby="sessions-devices">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 id="sessions-devices" className="text-[15px] font-semibold text-[#0b1c30]">
              Where you&apos;re signed in
            </h3>
            {!loading && sessions.length > 0 ? (
              <p className="text-[13px] text-[#6b7280]">
                {sessions.length} of {SESSION_POLICY.maxDevices} devices
              </p>
            ) : null}
          </div>
          {others > 0 ? (
            <button
              type="button"
              onClick={() => void endOthers()}
              disabled={busy !== null}
              aria-label="Sign out all other devices"
              className={`min-h-[36px] shrink-0 cursor-pointer rounded-lg border border-[#cbd2db] bg-white px-3.5 text-[13px] font-semibold text-[#374151] transition-colors hover:border-[#9ca3af] hover:bg-[#f6f7f9] disabled:cursor-not-allowed disabled:opacity-60 ${FOCUS}`}
            >
              Sign out of all other devices
            </button>
          ) : null}
        </div>

        {error ? (
          <p role="alert" className="mt-3 flex items-start gap-2 text-sm font-medium text-[#b42318]">
            <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
            {error}
          </p>
        ) : null}
        {notice ? (
          <p role="status" className="mt-3 text-sm text-[#374151]">
            {notice}
          </p>
        ) : null}

        {loading ? (
          <SettingsRowsSkeleton label="Loading your sessions…" rows={2} />
        ) : sessions.length === 0 ? (
          <p className="mt-4 text-sm text-[#6b7280]">No active sessions</p>
        ) : (
          <table className="mt-3 w-full border-collapse">
            <thead>
              <tr className="border-b border-[#e5e7eb]">
                <th scope="col" className={HEAD}>Device</th>
                <th scope="col" className={`${HEAD} hidden md:table-cell`}>Network</th>
                <th scope="col" className={`${HEAD} hidden sm:table-cell`}>Signed in</th>
                <th scope="col" className={HEAD}>Last active</th>
                <th scope="col" className={HEAD}>
                  <span className="sr-only">Action</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {ordered.map((session) => (
                <tr key={session.id} className="border-b border-[#eef0f3] last:border-b-0">
                  <td className={CELL}>
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-[#0b1c30]">{session.device}</span>
                      {session.current ? (
                        <span className="rounded-full bg-[#eff4ff] px-2 py-0.5 text-[11px] font-semibold text-[#3525cd]">Current</span>
                      ) : null}
                    </span>
                    {/* On a phone the network folds under the device. */}
                    <span className="mt-0.5 block text-xs text-[#6b7280] md:hidden">{network(session.maskedIp)}</span>
                  </td>
                  <td className={`${CELL} hidden md:table-cell`}>{network(session.maskedIp)}</td>
                  <td className={`${CELL} hidden whitespace-nowrap sm:table-cell`}>{when(session.createdAt)}</td>
                  <td className={`${CELL} whitespace-nowrap`}>{session.current ? 'Now' : when(session.lastSeenAt)}</td>
                  <td className={`${CELL} text-right`}>
                    {session.current ? null : (
                      <button
                        type="button"
                        onClick={() => void endOne(session)}
                        disabled={busy !== null}
                        aria-label={`Sign out ${session.device}`}
                        className={LINK_BUTTON}
                      >
                        Sign out
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        <p className="mt-3 text-xs text-[#6b7280]">
          Sessions end after {SESSION_POLICY.idleMinutes} minutes of inactivity or {SESSION_POLICY.lifetimeDays} days. New sign-ins are
          emailed to you ·{' '}
          <a href="#notifications-alerts" className={`font-semibold text-[#3525cd] hover:underline ${FOCUS}`}>
            Manage alerts
          </a>{' '}
          ·{' '}
          <a href="#password-security" className={`font-semibold text-[#3525cd] hover:underline ${FOCUS}`}>
            Change password
          </a>
        </p>
      </section>

      <section aria-labelledby="sessions-history">
        <h3 id="sessions-history" className="text-[15px] font-semibold text-[#0b1c30]">
          Recent sign-ins
        </h3>
        {loading ? (
          <SettingsRowsSkeleton label="Loading your sign-ins…" rows={3} className="space-y-2" />
        ) : history.length === 0 ? (
          <p className="mt-4 text-sm text-[#6b7280]">No sign-ins yet</p>
        ) : (
          <table className="mt-3 w-full border-collapse">
            <thead>
              <tr className="border-b border-[#e5e7eb]">
                <th scope="col" className={HEAD}>Result</th>
                <th scope="col" className={HEAD}>Device</th>
                <th scope="col" className={`${HEAD} hidden md:table-cell`}>Network</th>
                <th scope="col" className={HEAD}>Time</th>
              </tr>
            </thead>
            <tbody>
              {history.map((event) => {
                const failed = event.result === 'failure';
                return (
                  <tr key={event.id} className="border-b border-[#eef0f3] last:border-b-0">
                    <td className={`${CELL} whitespace-nowrap`}>
                      {failed ? (
                        <span className="font-semibold text-[#b42318]">Failed</span>
                      ) : (
                        <span className="text-[#0b1c30]">Signed in</span>
                      )}
                    </td>
                    <td className={CELL}>
                      <span className="text-[#0b1c30]">{event.device || 'Unknown device'}</span>
                      <span className="mt-0.5 block text-xs text-[#6b7280] md:hidden">{network(event.maskedIp)}</span>
                    </td>
                    <td className={`${CELL} hidden md:table-cell`}>{network(event.maskedIp)}</td>
                    <td className={`${CELL} whitespace-nowrap`}>{when(event.at)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
