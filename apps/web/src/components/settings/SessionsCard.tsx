'use client';

import { CircleCheck, CircleX, KeyRound, Laptop, LogOut, Mail, MonitorSmartphone, Smartphone, Timer, TriangleAlert } from 'lucide-react';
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
import { SettingsRowsSkeleton } from '@/components/app/PageSkeletons';

/**
 * Where the person is signed in, and how they got there (M2-6-12D).
 *
 * Laid out as account-security pages usually are: this device on its own at the
 * top, every other device in one list with its own Sign out, a single "sign out
 * all other devices" at the end, then the recent sign-ins as a short timeline in
 * which a failed attempt stands out.
 *
 * Privacy, in the words on the screen: the network is shortened so it cannot
 * point at one address, and the device is a browser and an operating system,
 * never a version.
 */

function when(iso: string): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return '';
  const minutes = Math.round((Date.now() - then) / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? '' : 's'} ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? '' : 's'} ago`;
}

const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3525cd]';
const QUIET = `inline-flex min-h-[36px] shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-[#c3ceec] bg-white px-3.5 text-[13px] font-semibold text-[#2b3a55] transition-colors hover:border-[#9aa8d6] hover:bg-[#f4f7ff] disabled:cursor-not-allowed disabled:opacity-60 ${FOCUS}`;

/** A phone or a computer, from the device's own name ("Safari on iPhone"). */
function DeviceIcon({ device, current }: { device: string; current?: boolean }) {
  const Icon = /iphone|android|ipad|mobile/i.test(device) ? Smartphone : Laptop;
  return (
    <Icon
      aria-hidden="true"
      className={`h-6 w-6 shrink-0 ${current ? 'text-[#3525cd]' : 'text-[#6b7280]'}`}
      strokeWidth={1.6}
    />
  );
}

function SessionRow({
  session,
  busy,
  onSignOut,
}: {
  session: SessionView;
  busy: boolean;
  onSignOut?: () => void;
}) {
  return (
    <li className="flex flex-wrap items-center gap-3 px-4 py-3.5">
      <DeviceIcon device={session.device} current={session.current} />
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-[#0b1c30]">
          {session.device}
          {session.current ? (
            <span className="rounded border border-[#c7d2fe] px-1.5 py-px text-[11px] font-semibold text-[#3525cd]">This device</span>
          ) : null}
        </p>
        <p className="text-[13px] text-[#565e74]">
          {session.maskedIp ? `${session.maskedIp} network · ` : ''}
          {session.current ? (
            <span className="inline-flex items-center gap-1 font-medium text-[#0d6b06]">
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#16a34a]" /> Active now
            </span>
          ) : (
            `Last active ${when(session.lastSeenAt)}`
          )}
        </p>
      </div>
      {onSignOut ? (
        <button type="button" onClick={onSignOut} disabled={busy} aria-label={`Sign out ${session.device}`} className={QUIET}>
          <LogOut className="h-4 w-4" strokeWidth={2.1} aria-hidden="true" />
          Sign out
        </button>
      ) : null}
    </li>
  );
}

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
      setNotice(`${session.device} was signed out.`);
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
      setNotice(revoked > 0 ? `${revoked} other session${revoked === 1 ? '' : 's'} signed out.` : 'No other sessions were open.');
      await load();
    } catch (cause) {
      setError(getErrorMessage(cause));
    } finally {
      setBusy(null);
    }
  };

  const current = sessions.filter((session) => session.current);
  const others = sessions.filter((session) => !session.current);
  const failures = events.slice(0, 10).filter((event) => event.result === 'failure').length;

  return (
    <div className="space-y-7">
      <section aria-labelledby="sessions-devices">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 id="sessions-devices" className="text-[15px] font-semibold text-[#0b1c30]">
            Where you are signed in
          </h3>
          {!loading && sessions.length > 0 ? (
            <span className="text-[13px] text-[#6b7280]">
              {sessions.length} of {SESSION_POLICY.maxDevices} devices
            </span>
          ) : null}
        </div>
        <p className="mt-1 text-[13px] leading-5 text-[#565e74]">
          We show the browser and the network of each device. The network is shortened so it cannot point at one address,
          and a device you have not used for six months is removed.
        </p>

        {/* The rules, as plain facts: what keeps you signed in and what ends it. */}
        <ul aria-label="How sessions work" className="mt-3 grid gap-x-6 gap-y-2 text-[13px] text-[#374151] sm:grid-cols-2">
          <li className="flex items-start gap-2">
            <MonitorSmartphone className="mt-0.5 h-4 w-4 shrink-0 text-[#6b7280]" strokeWidth={1.8} aria-hidden="true" />
            Up to {SESSION_POLICY.maxDevices} devices at once; signing in on another ends the oldest.
          </li>
          <li className="flex items-start gap-2">
            <Timer className="mt-0.5 h-4 w-4 shrink-0 text-[#6b7280]" strokeWidth={1.8} aria-hidden="true" />
            Signed out after {SESSION_POLICY.idleMinutes} minutes without activity, and every {SESSION_POLICY.lifetimeDays} days.
          </li>
          <li className="flex items-start gap-2">
            <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-[#6b7280]" strokeWidth={1.8} aria-hidden="true" />
            A device that passed the emailed code is remembered for {SESSION_POLICY.rememberedDays} days.
          </li>
          <li className="flex items-start gap-2">
            <Mail className="mt-0.5 h-4 w-4 shrink-0 text-[#6b7280]" strokeWidth={1.8} aria-hidden="true" />
            <span>
              We email you when a new device signs in. Always on, with{' '}
              <a href="#notifications-alerts" className="font-semibold text-[#3525cd] hover:underline">
                Account &amp; Security alerts
              </a>
              .
            </span>
          </li>
        </ul>

        {error ? (
          <p role="alert" className="mt-3 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
            <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
            {error}
          </p>
        ) : null}
        {notice ? (
          <p role="status" className="mt-3 rounded-xl border border-[#dde5fa] bg-[#eff4ff] px-4 py-3 text-sm font-medium text-[#3525cd]">
            {notice}
          </p>
        ) : null}

        {loading ? (
          <SettingsRowsSkeleton label="Loading your sessions…" rows={2} />
        ) : sessions.length === 0 ? (
          <p className="mt-4 text-sm text-[#565e74]">No active sessions.</p>
        ) : (
          <div className="mt-4 overflow-hidden rounded-xl border border-[#e2e6ec] bg-white">
            {current.length > 0 ? (
              <ul aria-label="This device">
                {current.map((session) => (
                  <SessionRow key={session.id} session={session} busy={busy !== null} />
                ))}
              </ul>
            ) : null}
            {others.length > 0 ? (
              <>
                <p className="border-t border-[#eef0f3] px-4 pb-1 pt-3 text-xs font-semibold text-[#565e74]">
                  Other devices ({others.length})
                </p>
                <ul aria-label="Other devices" className="divide-y divide-[#eef0f3]">
                  {others.map((session) => (
                    <SessionRow key={session.id} session={session} busy={busy !== null} onSignOut={() => void endOne(session)} />
                  ))}
                </ul>
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#eef0f3] px-4 py-3">
                  <p className="text-[13px] text-[#565e74]">
                    Don&apos;t recognise a device? Sign it out, then{' '}
                    <a href="#password-security" className="font-semibold text-[#3525cd] hover:underline">
                      change your password
                    </a>
                    .
                  </p>
                  <button
                    type="button"
                    onClick={() => void endOthers()}
                    disabled={busy !== null}
                    aria-label="Sign out all other devices"
                    className={`${QUIET} border-[#fecaca] text-[#b00020] hover:border-[#fca5a5] hover:bg-[#fff1f2]`}
                  >
                    <LogOut className="h-4 w-4" strokeWidth={2.1} aria-hidden="true" />
                    Sign out all other devices
                  </button>
                </div>
              </>
            ) : (
              <p className="border-t border-[#eef0f3] px-4 py-3 text-[13px] text-[#565e74]">You are not signed in anywhere else.</p>
            )}
          </div>
        )}
      </section>

      <section aria-labelledby="sessions-history">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 id="sessions-history" className="text-[15px] font-semibold text-[#0b1c30]">
            Recent sign-ins
          </h3>
          {failures > 0 ? (
            <span className="text-[13px] font-semibold text-[#b42318]">
              {failures} failed attempt{failures === 1 ? '' : 's'}
            </span>
          ) : null}
        </div>
        <p className="mt-1 text-[13px] text-[#565e74]">Every sign-in and every failed attempt on your account, newest first.</p>
        {loading ? (
          <SettingsRowsSkeleton label="Loading your sign-ins…" rows={3} className="space-y-2" />
        ) : events.length === 0 ? (
          <p className="mt-4 text-sm text-[#565e74]">No sign-ins yet.</p>
        ) : (
          <ol className="mt-4 overflow-hidden rounded-xl border border-[#e2e6ec] bg-white">
            {events.slice(0, 10).map((event, index) => {
              const failed = event.result === 'failure';
              const Icon = failed ? CircleX : CircleCheck;
              return (
                <li
                  key={event.id}
                  className={`flex items-center gap-3 px-4 py-3 ${index > 0 ? 'border-t border-[#eef0f3]' : ''}`}
                >
                  <Icon
                    className={`h-5 w-5 shrink-0 ${failed ? 'text-[#b42318]' : 'text-[#9ca3af]'}`}
                    strokeWidth={2}
                    aria-hidden="true"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-[#0b1c30]">
                      {failed ? 'Failed sign-in' : 'Sign-in'}
                      {event.device ? <span className="font-normal text-[#565e74]"> · {event.device}</span> : null}
                    </p>
                    <p className="text-[13px] text-[#565e74]">
                      {event.maskedIp ? `${event.maskedIp} network · ` : ''}
                      {when(event.at)}
                    </p>
                  </div>
                  {failed ? (
                    <span className="shrink-0 text-[12px] font-semibold text-[#b42318]">
                      Failed
                    </span>
                  ) : null}
                </li>
              );
            })}
          </ol>
        )}
      </section>
    </div>
  );
}
