'use client';

import { LogIn, MonitorSmartphone, ShieldCheck, TriangleAlert } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';

import {
  fetchLoginActivity,
  fetchSessions,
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
 * The card replaces the "Soon" row that stood here before: the sessions and
 * the sign-in history are real now.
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

function SignOutButton({
  onClick,
  disabled,
  label,
}: {
  onClick: () => void;
  disabled?: boolean;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className="inline-flex min-h-[40px] shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-white px-4 text-sm font-bold text-[#3525cd] shadow-sm ring-1 ring-[#dde5fa] transition-colors hover:bg-[#f6f8ff] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3525cd] disabled:cursor-not-allowed disabled:opacity-60"
    >
      Sign out
    </button>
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
      setNotice('That session was signed out.');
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

  const others = sessions.filter((session) => !session.current);

  return (
    <div className="space-y-6">
      <div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-[15px] font-semibold text-[#0b1c30]">Devices you are signed in on</p>
          {others.length > 0 ? (
            <SignOutButton onClick={() => void endOthers()} disabled={busy !== null} label="Sign out all other devices" />
          ) : null}
        </div>
        <p className="mt-1 text-[13px] text-[#565e74]">
          We show the browser and the network of each device. The network is shortened so it cannot point at one
          address, and a device you have not used for six months is removed.
        </p>

        {error ? (
          <p role="alert" className="mt-3 flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
            <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
            {error}
          </p>
        ) : null}
        {notice ? (
          <p role="status" className="mt-3 rounded-2xl border border-[#dde5fa] bg-[#eff4ff] px-4 py-3 text-sm font-medium text-[#3525cd]">
            {notice}
          </p>
        ) : null}

        {loading ? (
          <SettingsRowsSkeleton label="Loading your sessions…" rows={2} />
        ) : sessions.length === 0 ? (
          <p className="mt-4 text-sm text-[#565e74]">No active sessions.</p>
        ) : (
          <ul className="mt-4 space-y-2.5">
            {sessions.map((session) => (
              <li
                key={session.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#eff4ff] px-4 py-3.5"
              >
                <div className="flex min-w-0 items-center gap-3.5">
                  <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white text-[#3525cd] shadow-sm">
                    <MonitorSmartphone className="h-5 w-5" strokeWidth={1.8} />
                  </span>
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 text-[15px] font-semibold text-[#0b1c30]">
                      {session.device}
                      {session.current ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#dae2fd] px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-[#3525cd]">
                          <ShieldCheck className="h-3 w-3" strokeWidth={2.4} aria-hidden="true" /> This device
                        </span>
                      ) : null}
                    </p>
                    <p className="text-[13px] text-[#565e74]">
                      {session.maskedIp ? `${session.maskedIp} · ` : ''}Last active {when(session.lastSeenAt)}
                    </p>
                  </div>
                </div>
                {session.current ? null : (
                  <SignOutButton
                    onClick={() => void endOne(session)}
                    disabled={busy !== null}
                    label={`Sign out ${session.device}`}
                  />
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div>
        <p className="text-[15px] font-semibold text-[#0b1c30]">Recent sign-ins</p>
        <p className="mt-1 text-[13px] text-[#565e74]">
          Every sign-in and every failed attempt on your account, newest first.
        </p>
        {loading ? (
          <SettingsRowsSkeleton label="Loading your sign-ins…" rows={3} className="space-y-2" />
        ) : events.length === 0 ? (
          <p className="mt-4 text-sm text-[#565e74]">No sign-ins yet.</p>
        ) : (
          <ul className="mt-4 space-y-2">
            {events.slice(0, 10).map((event) => (
              <li
                key={event.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#eff4ff] px-4 py-3"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white text-[#3525cd] shadow-sm">
                    <LogIn className="h-4 w-4" strokeWidth={2} />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#0b1c30]">
                      {event.result === 'failure' ? 'Failed sign-in' : 'Sign-in'}
                      {event.device ? ` · ${event.device}` : ''}
                    </p>
                    <p className="text-[13px] text-[#565e74]">
                      {event.maskedIp ? `${event.maskedIp} · ` : ''}
                      {when(event.at)}
                    </p>
                  </div>
                </div>
                {event.result === 'failure' ? (
                  <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-rose-700">
                    Failed
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
