'use client';

import {
  Bell,
  Briefcase,
  CalendarRange,
  CheckCircle2,
  Clock,
  GraduationCap,
  Heart,
  Lock,
  Mail,
  MessageCircle,
  ShieldCheck,
  UserPlus,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState, type ReactNode } from 'react';

import {
  fetchNotificationPreferences,
  updateNotificationPreferences,
  type NotificationPreferences,
} from '@/lib/api/notifications';

type Key = keyof NotificationPreferences;
/** The keys that are switches (everything but the digest hour). */
type SwitchKey = Exclude<Key, 'digestHour'>;

interface Option {
  key: SwitchKey;
  Icon: LucideIcon;
  title: string;
  text: string;
}

/** What shows in the bell. Each is its own switch; all start on. */
const BELL_OPTIONS: readonly Option[] = [
  { key: 'inAppLikes', Icon: Heart, title: 'Likes', text: 'When someone likes your post.' },
  { key: 'inAppComments', Icon: MessageCircle, title: 'Reviews and mentions', text: 'When someone reviews your post or mentions you.' },
  { key: 'inAppConnections', Icon: UserPlus, title: 'Connections', text: 'Connection requests, and when they are accepted or declined.' },
  { key: 'inAppFollowing', Icon: Users, title: 'People and organisations you follow', text: 'When someone you follow shares a new post.' },
  { key: 'inAppWallet', Icon: Wallet, title: 'Wallet and credits', text: 'When credits are charged or added.' },
];

/** The hours a digest can be sent, as "9:00 AM". */
const DIGEST_HOURS = Array.from({ length: 24 }, (_, hour) => ({
  hour,
  label: `${hour % 12 === 0 ? 12 : hour % 12}:00 ${hour < 12 ? 'AM' : 'PM'}`,
}));

/** Emails the person opts into. Off until they switch them on. */
const EMAIL_OPTIONS: readonly Option[] = [
  { key: 'customJobs', Icon: Briefcase, title: 'Jobs matching my profile', text: 'Only when a job matches your skills, job title and preferred location.' },
  { key: 'customCity', Icon: CalendarRange, title: 'Events in my city', text: 'Events in the city on your profile.' },
  { key: 'customCollege', Icon: GraduationCap, title: 'Events in my college', text: 'Events from your college or department.' },
];

function Switch({ checked, disabled, label, onChange }: { checked: boolean; disabled?: boolean; label: string; onChange: (value: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative h-6 w-11 shrink-0 cursor-pointer rounded-full transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3525cd] disabled:cursor-not-allowed disabled:opacity-50 ${
        checked ? 'bg-[#3525cd]' : 'bg-slate-300'
      }`}
    >
      <span aria-hidden="true" className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${checked ? 'left-[22px]' : 'left-0.5'}`} />
    </button>
  );
}

function Row({
  Icon,
  title,
  text,
  control,
  indent,
  muted,
}: {
  Icon: LucideIcon;
  title: string;
  text: string;
  control: ReactNode;
  indent?: boolean;
  muted?: boolean;
}) {
  return (
    <div className={`flex items-center justify-between gap-4 py-3 ${indent ? 'pl-8' : ''} ${muted ? 'opacity-60' : ''}`}>
      <div className="flex min-w-0 items-start gap-3.5">
        <Icon className="mt-0.5 h-5 w-5 shrink-0 text-[#565e74]" strokeWidth={1.8} aria-hidden="true" />
        <div className="min-w-0">
          <p className="text-[15px] font-semibold text-[#0b1c30]">{title}</p>
          <p className="mt-0.5 text-[13px] leading-5 text-[#565e74]">{text}</p>
        </div>
      </div>
      {control}
    </div>
  );
}

function SubHeading({ children }: { children: ReactNode }) {
  return <p className="pb-1 pt-4 text-[11px] font-bold uppercase tracking-wide text-[#8a92a6]">{children}</p>;
}

function Group({ title, note, children }: { title: string; note?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-[#e6ecfb] px-4 pb-1 pt-4 sm:px-5">
      <h3 className="text-xs font-bold uppercase tracking-wide text-[#565e74]">{title}</h3>
      {note ? <p className="mt-1 text-[13px] leading-5 text-[#565e74]">{note}</p> : null}
      <div className="mt-2 divide-y divide-[#eef2fc]">{children}</div>
    </section>
  );
}

/**
 * Notification settings, grouped the way other platforms do it. Every switch
 * saves the moment it is flipped (no Save button) and goes back if the save
 * fails:
 *
 *   Always on     application decisions and verification results; shown, locked.
 *   In the bell   one switch for the bell, then one per kind of activity; the
 *                 kinds are greyed out while the bell is off.
 *   By email      the daily digest, then the three opt-in matches; greyed out
 *                 while the digest is off.
 */
export default function NotificationPreferencesCard() {
  const [prefs, setPrefs] = useState<NotificationPreferences | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [pending, setPending] = useState<ReadonlySet<Key>>(new Set());
  const latest = useRef<NotificationPreferences | null>(null);
  latest.current = prefs;

  useEffect(() => {
    fetchNotificationPreferences()
      .then(setPrefs)
      .catch(() => setError('Notification settings could not be loaded.'));
  }, []);

  const change = async (key: Key, value: boolean | number) => {
    const before = latest.current;
    if (!before) return;
    setError(null);
    setPrefs({ ...before, [key]: value });
    setPending((current) => new Set(current).add(key));
    try {
      const updated = await updateNotificationPreferences({ [key]: value });
      setPrefs((current) => (current ? { ...current, ...updated } : updated));
      setSavedAt(Date.now());
    } catch {
      setPrefs((current) => (current ? { ...current, [key]: before[key] } : current));
      setError('That change could not be saved. Try again.');
    } finally {
      setPending((current) => {
        const next = new Set(current);
        next.delete(key);
        return next;
      });
    }
  };

  if (!prefs) {
    return error ? (
      <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
        {error}
      </p>
    ) : (
      <div className="space-y-3 py-1">
        {[0, 1, 2].map((index) => (
          <div key={index} className="h-14 animate-pulse rounded-lg bg-slate-100" />
        ))}
      </div>
    );
  }

  const sw = (key: SwitchKey, label: string, disabled = false) => (
    <Switch checked={prefs[key]} label={label} disabled={disabled || pending.has(key)} onChange={(value) => void change(key, value)} />
  );

  return (
    <div className="space-y-4">
      <Group title="Always on" note="Decisions about you are never hidden. They reach the bell and your email right away.">
        <Row
          Icon={CheckCircle2}
          title="Application decisions"
          text="When an application you sent is accepted or turned down."
          control={<Lock className="h-4 w-4 shrink-0 text-[#565e74]" strokeWidth={2} aria-label="Always on" />}
        />
        <Row
          Icon={ShieldCheck}
          title="Verification results"
          text="When your account or organisation is verified or refused."
          control={<Lock className="h-4 w-4 shrink-0 text-[#565e74]" strokeWidth={2} aria-label="Always on" />}
        />
      </Group>

      <Group title="In the bell" note="Activity shows under the bell. It is never sent by email.">
        <Row Icon={Bell} title="Show activity in the bell" text="Turn this off to stop all of the below." control={sw('inApp', 'Show activity in the bell')} />
        {BELL_OPTIONS.map(({ key, Icon, title, text }) => (
          <Row key={key} indent muted={!prefs.inApp} Icon={Icon} title={title} text={text} control={sw(key, title, !prefs.inApp)} />
        ))}
      </Group>

      <Group title="By email" note={
        <>
          Off until you turn it on. One email a day, at the time you pick. We use your email address only for this digest, and you can switch it off here at any time. Sending starts soon; your choices are saved now.{' '}
          <Link href="/privacy?from=settings" className="font-semibold text-[#3525cd] hover:underline">
            How we use your data
          </Link>
        </>
      }>
        <Row Icon={Mail} title="Daily email digest" text="One summary a day instead of many emails." control={sw('emailDigest', 'Daily email digest')} />
        <Row
          indent
          muted={!prefs.emailDigest}
          Icon={Clock}
          title="Send it at"
          text="Your local time (Indian Standard Time)."
          control={
            <select
              aria-label="Digest time"
              value={prefs.digestHour}
              disabled={!prefs.emailDigest || pending.has('digestHour')}
              onChange={(event) => void change('digestHour', Number(event.target.value))}
              className="min-h-[40px] shrink-0 cursor-pointer rounded-xl border border-[#c3ceec] bg-white px-3 text-sm font-semibold text-[#0b1c30] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3525cd] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {DIGEST_HOURS.map(({ hour, label }) => (
                <option key={hour} value={hour}>
                  {label}
                </option>
              ))}
            </select>
          }
        />
        <SubHeading>Matches for you</SubHeading>
        {EMAIL_OPTIONS.map(({ key, Icon, title, text }) => (
          <Row key={key} indent muted={!prefs.emailDigest} Icon={Icon} title={title} text={text} control={sw(key, title, !prefs.emailDigest)} />
        ))}
      </Group>

      <div aria-live="polite" className="min-h-[20px]">
        {error ? (
          <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
            {error}
          </p>
        ) : savedAt ? (
          <p role="status" className="text-sm font-semibold text-[#128807]">Saved.</p>
        ) : null}
      </div>
    </div>
  );
}
