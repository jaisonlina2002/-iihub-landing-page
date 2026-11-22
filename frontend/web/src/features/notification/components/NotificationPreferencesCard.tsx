'use client';

import { Bell, BellRing, Clock, Heart, Lock, Mail, MessageCircle, ShieldCheck, UserPlus, Users, Wallet, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState, type ReactNode } from 'react';

import {
  fetchNotificationPreferences,
  updateNotificationPreferences,
  type NotificationPreferences,
} from '@/features/notification/api/notifications';
import { openAlertsModal } from '@/features/notification/custom-alerts/modal';
import { SkeletonRegion } from '@/shared/ui/Skeleton';

type Key = keyof NotificationPreferences;
/** The keys that are switches on this card. */
type SwitchKey = Extract<
  Key,
  'inApp' | 'inAppLikes' | 'inAppComments' | 'inAppConnections' | 'inAppFollowing' | 'inAppWallet' | 'inAppAlerts' | 'emailDigest'
>;

/** The hours a digest can be sent, as "9:00 AM". */
const DIGEST_HOURS = Array.from({ length: 24 }, (_, hour) => ({
  hour,
  label: `${hour % 12 === 0 ? 12 : hour % 12}:00 ${hour < 12 ? 'AM' : 'PM'}`,
}));

function Switch({ checked, disabled, label, onChange }: { checked: boolean; disabled?: boolean; label: string; onChange: (value: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative h-6 w-11 shrink-0 cursor-pointer rounded-full transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50 ${
        checked ? 'bg-primary' : 'bg-slate-300'
      }`}
    >
      <span aria-hidden="true" className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${checked ? 'left-[22px]' : 'left-0.5'}`} />
    </button>
  );
}

/** A switch that is on and cannot be changed. It looks locked and says so to a screen reader. */
function LockedOn({ label }: { label: string }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#eef2ff] px-2.5 py-1 text-xs font-bold text-primary" role="img" aria-label={`${label}: always on`}>
      <Lock className="h-3.5 w-3.5" strokeWidth={2.2} aria-hidden="true" /> Always on
    </span>
  );
}

function Row({ Icon, title, text, control, indent, muted }: { Icon: LucideIcon; title: string; text: string; control: ReactNode; indent?: boolean; muted?: boolean }) {
  return (
    <div className={`flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3 max-sm:items-start ${indent ? 'pl-8 max-sm:pl-4' : ''} ${muted ? 'opacity-60' : ''}`}>
      <div className="flex min-w-0 flex-1 items-start gap-3.5">
        <Icon className="mt-0.5 h-5 w-5 shrink-0 text-muted" strokeWidth={1.8} aria-hidden="true" />
        <div className="min-w-0">
          <p className="text-[15px] font-semibold text-ink">{title}</p>
          <p className="mt-0.5 text-[13px] leading-5 text-muted">{text}</p>
        </div>
      </div>
      {control}
    </div>
  );
}

function Group({ title, note, children }: { title: string; note?: ReactNode; children: ReactNode }) {
  return (
    <section aria-label={title} className="rounded-2xl border border-[#e6ecfb] px-4 pb-1 pt-4 sm:px-5">
      <h3 className="text-xs font-bold uppercase tracking-wide text-muted">{title}</h3>
      {note ? <p className="mt-1 text-[13px] leading-5 text-muted">{note}</p> : null}
      <div className="mt-2 divide-y divide-[#eef2fc]">{children}</div>
    </section>
  );
}

/**
 * Notification settings. Every switch saves the moment it is flipped (no Save button) and goes back
 * if the save fails.
 *
 *   Account & Security  the only mandatory notifications; shown locked on, in the notification centre
 *                       and by email. The server refuses any attempt to turn them off.
 *   Activity            the master switch, then likes, reviews and mentions, connections, organisations
 *                       you follow, and wallet (credits added or spent, with one switch for its email).
 *   Custom alerts       an on/off switch for alert matches in the notification centre. The matches are
 *                       kept in the custom alerts window either way; email is chosen on each alert.
 *   Daily email digest  the digest and the hour it is sent.
 */
export default function NotificationPreferencesCard() {
  const [prefs, setPrefs] = useState<NotificationPreferences | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());
  const latest = useRef<NotificationPreferences | null>(null);
  latest.current = prefs;

  useEffect(() => {
    fetchNotificationPreferences()
      .then(setPrefs)
      .catch(() => setError('Notification settings could not be loaded.'));
  }, []);

  /** Saves one or more settings at once; on a failure they all go back. */
  const apply = async (patch: Partial<NotificationPreferences>) => {
    const before = latest.current;
    if (!before) return;
    const keys = Object.keys(patch) as Key[];
    const id = keys.join('+');
    setError(null);
    setPrefs({ ...before, ...patch });
    setPending((current) => new Set(current).add(id));
    try {
      const updated = await updateNotificationPreferences(patch);
      setPrefs((current) => (current ? { ...current, ...updated } : updated));
      setSavedAt(Date.now());
    } catch {
      setPrefs((current) => (current ? { ...current, ...Object.fromEntries(keys.map((key) => [key, before[key]])) } : current));
      setError('That change could not be saved. Try again.');
    } finally {
      setPending((current) => {
        const next = new Set(current);
        next.delete(id);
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
      <SkeletonRegion label="Loading your notification choices…" testId="settings-card-skeleton" className="py-1">
        <div className="space-y-3">
          {[0, 1, 2].map((index) => (
            <div key={index} className="flex h-14 items-center justify-between gap-3 rounded-lg bg-primary-soft px-4">
              <div className="h-3.5 w-2/5 rounded bg-white" />
              <div className="h-6 w-11 rounded-full bg-white" />
            </div>
          ))}
        </div>
      </SkeletonRegion>
    );
  }

  const sw = (key: SwitchKey, label: string, extraDisabled = false) => (
    <Switch checked={prefs[key]} label={label} disabled={pending.has(key) || extraDisabled} onChange={(value) => void apply({ [key]: value })} />
  );
  const centreOff = !prefs.inApp;
  // The wallet email is one choice for both credits added and credits spent.
  const walletEmail = prefs.emailWalletTopup || prefs.emailWalletSpend;

  return (
    <div className="space-y-4">
      <Group
        title="Account & Security"
        note="The only notifications you cannot turn off: the result of verifying your account or organisation, and security alerts such as a password change."
      >
        <Row Icon={ShieldCheck} title="In your notifications" text="Always shown, whatever else you switch off." control={<LockedOn label="Account and security in your notifications" />} />
        <Row Icon={Mail} title="By email" text="Always emailed to you as well." control={<LockedOn label="Account and security by email" />} />
      </Group>

      <Group title="Activity" note="Turn the first switch off to stop all of this in your notifications. Account & Security is never stopped.">
        <Row Icon={Bell} title="Show activity in your notifications" text="The master switch for everything below." control={sw('inApp', 'Show activity in your notifications')} />
        <Row indent muted={centreOff} Icon={Heart} title="Likes" text="When someone likes your post." control={sw('inAppLikes', 'Likes', centreOff)} />
        <Row indent muted={centreOff} Icon={MessageCircle} title="Reviews and mentions" text="When someone reviews your post or mentions you." control={sw('inAppComments', 'Reviews and mentions', centreOff)} />
        <Row indent muted={centreOff} Icon={UserPlus} title="Connections" text="Requests, accepted and declined." control={sw('inAppConnections', 'Connections', centreOff)} />
        <Row indent muted={centreOff} Icon={Users} title="Organisations you follow" text="When an organisation you follow publishes." control={sw('inAppFollowing', 'Organisations you follow', centreOff)} />
        <Row indent muted={centreOff} Icon={Wallet} title="Wallet" text="When credits are added or spent." control={sw('inAppWallet', 'Wallet', centreOff)} />
        <Row
          indent
          Icon={Mail}
          title="Email me about wallet activity"
          text="One email each time credits are added or spent. Off until you turn it on."
          control={
            <Switch
              checked={walletEmail}
              label="Email me about wallet activity"
              disabled={pending.has('emailWalletTopup+emailWalletSpend')}
              onChange={(value) => void apply({ emailWalletTopup: value, emailWalletSpend: value })}
            />
          }
        />
      </Group>

      <Group
        title="Custom alerts"
        note={
          <>
            Say what you want to hear about in your own words, and we tell you when a new post matches. Switch the row below off to stop matches in your notifications; they are still kept for 60 days, and email is chosen on each alert.
          </>
        }
      >
        <Row
          Icon={BellRing}
          title="Show custom alert matches in your notifications"
          text="A notification for every post that matches one of your alerts."
          muted={centreOff}
          control={sw('inAppAlerts', 'Show custom alert matches in your notifications', centreOff)}
        />
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3.5">
          <button
            type="button"
            onClick={() => openAlertsModal({ tab: 'alerts' })}
            className="inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-xl bg-primary px-5 text-sm font-bold text-white transition-colors hover:bg-primary-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            Manage custom alerts
          </button>
          <button type="button" onClick={() => openAlertsModal({ tab: 'matches' })} className="cursor-pointer text-sm font-semibold text-primary hover:underline">
            See all matching posts
          </button>
        </div>
      </Group>

      <Group
        title="Daily email digest"
        note={
          <>
            Off until you turn it on. One email a day, at the time you pick, with the matches of the alerts you chose to get by email: at most 10, newest first. We use your email address only for this, and you can switch it off here at any time.{' '}
            <Link href="/privacy?from=settings" className="font-semibold text-primary hover:underline">
              How we use your data
            </Link>
          </>
        }
      >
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
              onChange={(event) => void apply({ digestHour: Number(event.target.value) })}
              className="min-h-[40px] shrink-0 cursor-pointer rounded-xl border border-line-strong bg-white px-3 text-sm font-semibold text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50"
            >
              {DIGEST_HOURS.map(({ hour, label }) => (
                <option key={hour} value={hour}>
                  {label}
                </option>
              ))}
            </select>
          }
        />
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
