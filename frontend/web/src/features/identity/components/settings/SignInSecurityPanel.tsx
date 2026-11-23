'use client';

import {
  BellRing,
  CheckCircle2,
  ChevronDown,
  Info,
  Laptop,
  LogIn,
  Monitor,
  MonitorSmartphone,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Tablet,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { getAccountDetails } from '@/features/identity/api/account';
import { getErrorMessage } from '@/shared/api-client/client';
import {
  fetchLoginActivity,
  fetchSessions,
  fetchTrustedDevices,
  forgetTrustedDevice,
  forgetTrustedDevices,
  SESSION_POLICY,
  signOutOtherSessions,
  signOutSession,
  type SessionView,
  type SignInEvent,
  type TrustedDeviceView,
} from '@/features/identity/api/loginActivity';
import { formatDateTime } from '@/shared/utils/preferences';

import { SecurityCard } from '@/features/identity/components/account/AccountSections';

import { SecureAccountFlow } from './SecureAccountFlow';

/**
 * "Sign-in & security" (M2-6-18B): one page that says where the person is
 * signed in, what has happened recently, and what they can do about it.
 *
 * The page never shows a session id, a token or a full network address: the
 * server sends the shortened network and only to its owner. The security
 * alerts row is always on - it is the one category a person cannot switch off.
 */

const ROW = 'flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-primary-soft px-4 py-3.5';
const PLAIN_BUTTON =
  'inline-flex min-h-[40px] shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[#c3ceec] bg-white px-4 text-sm font-semibold text-[#0b1c30] transition-colors hover:bg-[#F8FAFC] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-60';

const when = (iso: string | null | undefined) => formatDateTime(iso) || 'unknown';

/** The kind of device, from its own name ("Safari on iPhone", "Chrome on Windows"). */
function deviceIcon(device: string | null | undefined): LucideIcon {
  const name = device ?? '';
  if (/ipad|tablet/i.test(name)) return Tablet;
  if (/iphone|android|mobile/i.test(name)) return Smartphone;
  if (/mac ?os|macintosh|chromeos|chrome os/i.test(name)) return Laptop;
  if (/windows|linux|ubuntu/i.test(name)) return Monitor;
  return MonitorSmartphone;
}

/** How the recent sign-ins are filtered. */
type Filter = 'all' | 'success' | 'failure';

export function SignInSecurityPanel() {
  const [sessions, setSessions] = useState<SessionView[]>([]);
  const [events, setEvents] = useState<SignInEvent[]>([]);
  const [trusted, setTrusted] = useState<TrustedDeviceView[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [showAll, setShowAll] = useState(false);
  const [confirmAll, setConfirmAll] = useState(false);
  const [flow, setFlow] = useState<string | null>(null);
  // For the password row: a Google-only account needs "Set password", not
  // "Change password". Read from /me; absent means assume a password (no false
  // "Set password" prompt shown to a password account on a stale response).
  const [passwordInfo, setPasswordInfo] = useState<{ email: string | null; hasPassword: boolean }>({ email: null, hasPassword: true });

  const load = useCallback(async () => {
    try {
      const [live, history, remembered] = await Promise.all([
        fetchSessions(),
        fetchLoginActivity(),
        fetchTrustedDevices(),
      ]);
      setSessions(live);
      setEvents(history);
      setTrusted(remembered);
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

  useEffect(() => {
    let cancelled = false;
    getAccountDetails().then((details) => {
      if (!cancelled && details) setPasswordInfo({ email: details.email, hasPassword: details.hasPassword });
    });
    return () => { cancelled = true; };
  }, []);

  // This device first, then the others by last activity.
  const ordered = useMemo(
    () =>
      [...sessions].sort(
        (a, b) => Number(b.current) - Number(a.current) || new Date(b.lastSeenAt).getTime() - new Date(a.lastSeenAt).getTime(),
      ),
    [sessions],
  );

  /**
   * M2-6-17: the session ends after 30 days whatever happens, so the person is
   * told a day before it does.
   */
  const endingSoon = useMemo(() => {
    const current = sessions.find((session) => session.current);
    if (!current) return null;
    const daysLeft = (new Date(current.createdAt).getTime() + SESSION_POLICY.lifetimeDays * 86_400_000 - Date.now()) / 86_400_000;
    if (daysLeft > 1) return null;
    const hours = Math.max(1, Math.round(daysLeft * 24));
    return hours;
  }, [sessions]);

  const filtered = useMemo(
    () => (filter === 'all' ? events : events.filter((event) => event.result === filter)),
    [events, filter],
  );
  const history = showAll ? filtered : filtered.slice(0, 5);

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

  const endAll = async () => {
    setBusy('all');
    setError(null);
    try {
      await signOutOtherSessions();
      setNotice('Every other device was signed out.');
      setConfirmAll(false);
      await load();
    } catch (cause) {
      setError(getErrorMessage(cause));
    } finally {
      setBusy(null);
    }
  };

  const forgetOne = async (device: TrustedDeviceView) => {
    setBusy(device.id);
    setError(null);
    try {
      await forgetTrustedDevice(device.id);
      setNotice(`${device.device} will ask for a code again next time.`);
      await load();
    } catch (cause) {
      setError(getErrorMessage(cause));
    } finally {
      setBusy(null);
    }
  };

  const forgetAll = async () => {
    setBusy('trusted');
    setError(null);
    try {
      await forgetTrustedDevices();
      setNotice('Every remembered device was forgotten.');
      await load();
    } catch (cause) {
      setError(getErrorMessage(cause));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-7">
      {/* ------------------------------------------------ the status at a glance */}
      <section aria-label="Security status" className="rounded-3xl border border-line bg-white p-5 shadow-card sm:p-6">
        <div className="flex flex-wrap items-center gap-4">
          <span aria-hidden="true" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#e8f0ff] text-[#2b4a7d]">
            <ShieldCheck className="h-6 w-6" strokeWidth={1.8} />
          </span>
          <div className="min-w-0">
            <h2 className="font-heading text-lg font-bold leading-tight text-ink">Your account is protected</h2>
            <p className="mt-0.5 text-sm text-muted">
              {loading ? 'Checking your sessions…' : `${sessions.length} of ${SESSION_POLICY.maxDevices} devices signed in`}
            </p>
          </div>
        </div>

        <dl className="mt-5 grid gap-3 sm:grid-cols-3">
          {[
            { label: 'Devices signed in', value: loading ? '—' : `${sessions.length} of ${SESSION_POLICY.maxDevices}` },
            { label: 'Two-step verification', value: 'Not on yet' },
            { label: 'Session length', value: `${SESSION_POLICY.lifetimeDays} days` },
          ].map((item) => (
            <div key={item.label} className="rounded-2xl bg-primary-soft px-4 py-3">
              <dt className="text-[12px] font-medium text-muted">{item.label}</dt>
              <dd className="mt-0.5 font-heading text-[15px] font-bold text-ink">{item.value}</dd>
            </div>
          ))}
        </dl>

        {endingSoon !== null ? (
          <p role="status" className="mt-4 flex items-start gap-2 rounded-2xl border border-[#f3d9a6] bg-[#fff8ec] px-4 py-3 text-sm font-medium text-[#8a5a00]">
            <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
            This sign-in ends in about {endingSoon} hour{endingSoon === 1 ? '' : 's'}. Sign in again then to keep it going.
          </p>
        ) : null}
      </section>

      {/* Password lives here too, so "Set password" is on the same page a
          person checks their sign-in security (not buried in Account settings). */}
      <SecurityCard email={passwordInfo.email} hasPassword={passwordInfo.hasPassword} />

      {error ? (
        <p role="alert" className="flex items-start gap-2 rounded-2xl border border-danger/30 bg-danger-soft px-4 py-3 text-sm font-medium text-danger">
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
          {error}
        </p>
      ) : null}
      {notice ? (
        <p role="status" className="rounded-2xl border border-line bg-primary-soft px-4 py-3 text-sm font-medium text-primary">
          {notice}
        </p>
      ) : null}

      {/* ------------------------------------------------ where you are signed in */}
      <section aria-labelledby="signed-in-title">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 id="signed-in-title" className="font-heading text-[15px] font-bold text-ink">
            Where you&apos;re signed in
          </h3>
          {!loading && sessions.length > 0 && !confirmAll ? (
            <button type="button" onClick={() => setConfirmAll(true)} disabled={busy !== null} className={PLAIN_BUTTON}>
              Sign out of all devices
            </button>
          ) : null}
        </div>

        {confirmAll ? (
          <div role="alertdialog" aria-label="Sign out of all devices" className={`${ROW} mt-3 bg-danger-soft`}>
            <p className="text-[13px] font-medium text-danger">Sign out of all devices? You&apos;ll need to sign in again here too.</p>
            <div className="flex gap-2">
              <button type="button" autoFocus onClick={() => void endAll()} disabled={busy !== null} className={PLAIN_BUTTON}>
                Sign out everywhere
              </button>
              <button type="button" onClick={() => setConfirmAll(false)} disabled={busy !== null} className={PLAIN_BUTTON}>
                Cancel
              </button>
            </div>
          </div>
        ) : null}

        {loading ? (
          <p className="mt-4 text-sm text-muted">Reading your devices…</p>
        ) : ordered.length === 0 ? (
          <p className="mt-4 text-sm text-muted">No active sessions</p>
        ) : (
          <ul aria-label="Devices signed in" className="mt-4 space-y-2.5">
            {ordered.map((session) => {
              const Icon = deviceIcon(session.device);
              return (
                <li key={session.id} className={ROW}>
                  <div className="flex min-w-0 items-center gap-3.5">
                    <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white text-primary shadow-sm">
                      <Icon className="h-5 w-5" strokeWidth={1.8} />
                    </span>
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-2 text-[15px] font-semibold text-ink">
                        {session.device}
                        {session.current ? (
                          <span className="rounded-full bg-primary-soft px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-primary">
                            This device
                          </span>
                        ) : null}
                      </p>
                      <p className="text-[13px] text-muted">
                        {[
                          session.maskedIp ? `${session.maskedIp} network` : null,
                          `Signed in ${when(session.createdAt)}`,
                          session.current ? null : `Last active ${when(session.lastSeenAt)}`,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void endOne(session)}
                    disabled={busy !== null}
                    aria-label={session.current ? 'Sign out of this device' : `Sign out ${session.device}`}
                    className={PLAIN_BUTTON}
                  >
                    Sign out
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* ------------------------------------------------ recent sign-in activity */}
      <section aria-labelledby="sign-in-activity-title">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 id="sign-in-activity-title" className="font-heading text-[15px] font-bold text-ink">
            Recent sign-in activity
          </h3>
          <div className="flex flex-wrap items-center gap-2">
            <div role="group" aria-label="Filter sign-ins" className="flex items-center gap-1 rounded-xl bg-primary-soft p-1">
              {([
                { id: 'all', label: 'All' },
                { id: 'success', label: 'Successful' },
                { id: 'failure', label: 'Failed' },
              ] as const).map((option) => (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={filter === option.id}
                  onClick={() => setFilter(option.id)}
                  className={`cursor-pointer rounded-lg px-3 py-1.5 text-[13px] font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
                    filter === option.id ? 'bg-white text-primary shadow-sm' : 'text-muted hover:text-ink'
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>
            {!loading && filtered.length > 5 ? (
              <button
                type="button"
                aria-expanded={showAll}
                onClick={() => setShowAll((value) => !value)}
                className="inline-flex min-h-[36px] cursor-pointer items-center gap-1 text-[13px] font-semibold text-primary hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                {showAll ? 'Show less' : `Show all (${filtered.length})`}
                <ChevronDown className={`h-3.5 w-3.5 transition-transform ${showAll ? 'rotate-180' : ''}`} strokeWidth={2.2} aria-hidden="true" />
              </button>
            ) : null}
          </div>
        </div>

        {loading ? (
          <p className="mt-4 text-sm text-muted">Reading your sign-ins…</p>
        ) : history.length === 0 ? (
          <p className="mt-4 text-sm text-muted">Nothing to show</p>
        ) : (
          <ul aria-label="Recent sign-ins" className="mt-4 space-y-2">
            {history.map((event) => {
              const failed = event.result === 'failure';
              const Icon = failed ? ShieldAlert : event.device ? deviceIcon(event.device) : LogIn;
              return (
                <li key={event.id} className={`${ROW} py-3`}>
                  <div className="flex min-w-0 items-center gap-3.5">
                    <span
                      aria-hidden="true"
                      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white shadow-sm ${failed ? 'text-danger' : 'text-primary'}`}
                    >
                      <Icon className="h-5 w-5" strokeWidth={1.8} />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-ink">
                        {failed ? 'Failed sign-in' : 'Signed in'}
                        {event.device ? <span className="font-normal text-muted"> · {event.device}</span> : null}
                      </p>
                      <p className="text-[13px] text-muted">
                        {event.maskedIp ? `${event.maskedIp} network · ` : ''}
                        {when(event.at)}
                      </p>
                    </div>
                  </div>
                  {failed ? (
                    <span className="rounded-full bg-danger-soft px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-danger">
                      Failed
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setFlow(event.device ?? null)}
                      className="inline-flex min-h-[36px] cursor-pointer items-center rounded-xl border border-[#c3ceec] bg-white px-3 text-[13px] font-semibold text-[#0b1c30] transition-colors hover:bg-[#F8FAFC] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                    >
                      This wasn&apos;t me
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* ------------------------------------------------ trusted devices */}
      <section aria-labelledby="trusted-devices-title">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 id="trusted-devices-title" className="font-heading text-[15px] font-bold text-ink">
            Trusted devices
          </h3>
          {trusted.length > 0 ? (
            <button type="button" onClick={() => void forgetAll()} disabled={busy !== null} className={PLAIN_BUTTON}>
              Forget all
            </button>
          ) : null}
        </div>
        <p className="mt-1 text-[13px] text-muted">
          A trusted device is asked for a code only once. Forgetting one means it is asked again next time.
        </p>

        {loading ? (
          <p className="mt-4 text-sm text-muted">Reading your trusted devices…</p>
        ) : trusted.length === 0 ? (
          <p className="mt-4 text-sm text-muted">No trusted devices yet.</p>
        ) : (
          <ul aria-label="Remembered devices" className="mt-4 space-y-2.5">
            {trusted.map((device) => (
              <li key={device.id} className={ROW}>
                <div className="flex min-w-0 items-center gap-3.5">
                  <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white text-primary shadow-sm">
                    {(() => {
                      const Icon = deviceIcon(device.device);
                      return <Icon className="h-5 w-5" strokeWidth={1.8} />;
                    })()}
                  </span>
                  <div className="min-w-0">
                    <p className="text-[15px] font-semibold text-ink">{device.device}</p>
                    <p className="text-[13px] text-muted">Remembered {when(device.trustedAt)}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void forgetOne(device)}
                  disabled={busy !== null}
                  aria-label={`Forget ${device.device}`}
                  className={PLAIN_BUTTON}
                >
                  Forget
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* ------------------------------------------------ the security alerts and how it works */}
      <section aria-labelledby="security-alerts-title" className="space-y-3">
        <h3 id="security-alerts-title" className="font-heading text-[15px] font-bold text-ink">
          Security alerts
        </h3>
        <div className={ROW}>
          <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white text-primary shadow-sm">
            <BellRing className="h-5 w-5" strokeWidth={1.8} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[15px] font-semibold text-ink">New sign-in alerts</p>
            <p className="text-[13px] text-muted">Always on. We write to you and email you when a new device signs in.</p>
          </div>
          <span className="rounded-full bg-primary-soft px-3 py-1 text-[12px] font-bold text-primary">Always on</span>
        </div>

        <div className={`${ROW} items-start`}>
          <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white text-primary shadow-sm">
            <Info className="h-5 w-5" strokeWidth={1.8} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[15px] font-semibold text-ink">How sessions work</p>
            <p className="mt-0.5 text-[13px] leading-relaxed text-muted">
              A session ends after {SESSION_POLICY.idleMinutes} minutes without real activity, and never lasts longer than{' '}
              {SESSION_POLICY.lifetimeDays} days. At most {SESSION_POLICY.maxDevices} devices are signed in at once; a new sign-in
              ends the one that has been idle the longest. The network we show is shortened - we never show a full address and we
              never look up a city for it.
            </p>
          </div>
        </div>

        <p className="flex items-start gap-1.5 px-1 text-[12px] leading-snug text-muted">
          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" strokeWidth={2} aria-hidden="true" />
          Everything on this page is yours alone. We show it to you and to nobody else.
        </p>
      </section>

      {flow !== null ? (
        <SecureAccountFlow suspect={flow} onClose={() => setFlow(null)} onChanged={() => void load()} />
      ) : null}
    </div>
  );
}
