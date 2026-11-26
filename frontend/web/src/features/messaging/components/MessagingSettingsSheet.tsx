'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

import { getErrorMessage } from '@/shared/api-client/client';
import { fetchMessagingSettings, saveMessagingSettings, type MessagingSettings } from '@/features/messaging/api/messaging';
import Sheet from './Sheet';

/**
 * Messaging choices, each its own switch and each saved at once (and audited
 * on the server as a record of consent). Optional uses - online status, email
 * alerts, the reply-window promise - are OFF until switched on, and switch off
 * in one tap from the same place.
 */
export default function MessagingSettingsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [settings, setSettings] = useState<MessagingSettings | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    fetchMessagingSettings()
      .then(setSettings)
      .catch((cause) => setError(getErrorMessage(cause) || 'Settings could not be loaded.'));
  }, [open]);

  async function save(patch: Partial<Omit<MessagingSettings, 'isMentor'>>) {
    if (!settings) return;
    const before = settings;
    setSettings({ ...settings, ...patch });
    setSaving(true);
    setError(null);
    try {
      setSettings(await saveMessagingSettings(patch));
    } catch (cause) {
      setSettings(before);
      setError(getErrorMessage(cause) || 'That change was not saved.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Sheet open={open} onClose={onClose} title="Messaging settings">
      {!settings ? (
        <p className="py-4 text-sm text-muted">{error ?? 'Loading…'}</p>
      ) : (
        <div className="space-y-5">
          <fieldset className="space-y-1" disabled={saving}>
            <legend className="mb-1 text-sm font-semibold text-ink">Who can message me</legend>
            <Choice
              checked={settings.dmPolicy === 'connections'}
              onChange={() => void save({ dmPolicy: 'connections' })}
              title="Only my connections"
              hint="People you’re not connected with can’t message you."
            />
            <Choice
              checked={settings.dmPolicy === 'verified'}
              onChange={() => void save({ dmPolicy: 'verified' })}
              title="Connections, and requests from verified adults"
              hint="Others can send one structured request that you accept or politely decline. People under 18 can only ever message their connections."
            />
          </fieldset>

          <Toggle
            checked={settings.showPresence}
            disabled={saving}
            onChange={(value) => void save({ showPresence: value })}
            title="Show when I’m online"
            hint="Only your connections see it, and only while you have i2HUB open."
          />
          <Toggle
            checked={settings.emailAlerts}
            disabled={saving}
            onChange={(value) => void save({ emailAlerts: value })}
            title="Email me about unread messages"
            hint="At most one email a day, with a count only — never the message text."
          />

          {settings.isMentor ? (
            <div className="space-y-2">
              <Toggle
                checked={settings.replyWindowEnabled}
                disabled={saving}
                onChange={(value) => void save({ replyWindowEnabled: value })}
                title="Show my reply promise to students"
                hint="People who send you a request see how soon you usually reply and how many request slots are left this week."
              />
              {settings.replyWindowEnabled ? (
                <div className="grid grid-cols-2 gap-2 pl-1">
                  <label className="text-xs font-semibold text-muted">
                    I reply within
                    <select
                      value={settings.replyDays}
                      onChange={(event) => void save({ replyDays: Number(event.target.value) })}
                      className="mt-1 block min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-2 text-sm text-ink"
                    >
                      {[1, 2, 3, 5, 7, 14].map((d) => (
                        <option key={d} value={d}>
                          {d} day{d === 1 ? '' : 's'}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="text-xs font-semibold text-muted">
                    Requests a week
                    <select
                      value={settings.weeklySlots}
                      onChange={(event) => void save({ weeklySlots: Number(event.target.value) })}
                      className="mt-1 block min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-2 text-sm text-ink"
                    >
                      {[3, 5, 10, 15, 20, 30, 50].map((n) => (
                        <option key={n} value={n}>
                          {n}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              ) : null}
            </div>
          ) : null}

          {error ? (
            <p role="alert" className="text-sm font-medium text-rose-700">
              {error}
            </p>
          ) : null}
          <p className="text-[11px] leading-4 text-muted">
            Your messages are used only to deliver them and keep you safe — never for ads.{' '}
            <Link href="/privacy" className="font-semibold text-primary underline">
              Privacy
            </Link>
          </p>
        </div>
      )}
    </Sheet>
  );
}

function Choice({ checked, onChange, title, hint }: { checked: boolean; onChange: () => void; title: string; hint: string }) {
  return (
    <label className="flex min-h-[44px] cursor-pointer items-start gap-3 rounded-lg p-2 hover:bg-slate-50">
      <input type="radio" name="dm-policy" checked={checked} onChange={onChange} className="mt-1 h-4 w-4 shrink-0" />
      <span className="min-w-0">
        <span className="block text-sm font-medium text-ink">{title}</span>
        <span className="block text-xs text-muted">{hint}</span>
      </span>
    </label>
  );
}

function Toggle({
  checked,
  onChange,
  title,
  hint,
  disabled,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  title: string;
  hint: string;
  disabled?: boolean;
}) {
  return (
    <label className="flex min-h-[44px] cursor-pointer items-start justify-between gap-3">
      <span className="min-w-0">
        <span className="block text-sm font-semibold text-ink">{title}</span>
        <span className="block text-xs text-muted">{hint}</span>
      </span>
      <input
        type="checkbox"
        role="switch"
        aria-checked={checked}
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        className="mt-1 h-5 w-9 shrink-0 cursor-pointer appearance-none rounded-full bg-slate-300 transition-colors before:block before:h-4 before:w-4 before:translate-x-0.5 before:translate-y-0.5 before:rounded-full before:bg-white before:transition-transform checked:bg-primary checked:before:translate-x-[18px]"
      />
    </label>
  );
}
