'use client';

import {
  Archive,
  BellRing,
  CheckCheck,
  Inbox,
  Keyboard,
  Link2,
  MessageSquare,
  Radio,
  Sparkles,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useState } from 'react';

import { getErrorMessage } from '@/shared/api-client/client';
import { SettingsCard, SettingsRow } from '@/features/identity/components/settings/SettingsCard';
import {
  fetchMessagingSettings,
  saveMessagingSettings,
  type MessagingSettings,
} from '@/features/messaging/api/messaging';

/** Settings -> Message: all switches persist through the audited settings API. */
export default function MessagingPreferencesCard() {
  const [settings, setSettings] = useState<MessagingSettings | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetchMessagingSettings()
      .then(setSettings)
      .catch((cause) => setError(getErrorMessage(cause) || 'Message settings could not be loaded.'));
  }, []);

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
    <SettingsCard
      id="message"
      Icon={MessageSquare}
      tile="bg-[#e7f7ee] text-[#128807]"
      title="Message"
      text="How chats look, who can start them and when they tidy themselves."
    >
      {!settings ? (
        <p className="text-sm text-muted">{error ?? 'Loading message settings…'}</p>
      ) : (
        <div className="space-y-5">
          <PreferenceGroup title="Core messaging controls">
            <ToggleRow Icon={Radio} title="Active status" text="Show whether you are currently active in the ecosystem."
              checked={settings.showPresence} disabled={saving} onChange={(v) => void save({ showPresence: v })} />
            <ToggleRow Icon={CheckCheck} title="Read receipt" text="Let others see when you have read their messages."
              checked={settings.readReceipts} disabled={saving} onChange={(v) => void save({ readReceipts: v })} />
            <ToggleRow Icon={Keyboard} title="Typing indicators" text="Show when you are actively typing a message."
              checked={settings.typingIndicators} disabled={saving} onChange={(v) => void save({ typingIndicators: v })} />
            <ToggleRow Icon={Sparkles} title="Messaging suggestion" text="Show quick reply suggestions while composing."
              checked={settings.suggestions} disabled={saving} onChange={(v) => void save({ suggestions: v })} />
            <ToggleRow Icon={BellRing} title="Messaging nudges" text="Show gentle reminders for unanswered or pending messages."
              checked={settings.nudges} disabled={saving} onChange={(v) => void save({ nudges: v })} />
            <ToggleRow Icon={Inbox} title="Focused Inbox" text="Separate priority conversations (Focused) from other messages (Other)."
              checked={settings.focusedInbox} disabled={saving} onChange={(v) => void save({ focusedInbox: v })} />
          </PreferenceGroup>

          <PreferenceGroup title="IIHub-unique messaging options">
            <ToggleRow Icon={Link2} title="Post-context tag in chats" text="Display which feed post or opening a message originated from."
              checked={settings.postContext} disabled={saving} onChange={(v) => void save({ postContext: v })} />
            <SettingsRow
              Icon={Users}
              title="Message sender scope"
              text="Control who can initiate new direct messages with you."
              action={
                <select
                  aria-label="Message sender scope"
                  value={settings.senderScope}
                  disabled={saving}
                  onChange={(e) => void save({ senderScope: e.target.value as MessagingSettings['senderScope'] })}
                  className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-ink"
                >
                  <option value="connections">Connections only</option>
                  <option value="ecosystem">Ecosystem members</option>
                </select>
              }
            />
            <SettingsRow
              Icon={Archive}
              title="Auto-archive inactive chats"
              text="Move quiet conversations to Archive to keep your inbox clean."
              action={
                <select
                  aria-label="Auto-archive inactive chats"
                  value={settings.autoArchiveDays}
                  disabled={saving}
                  onChange={(e) => void save({ autoArchiveDays: Number(e.target.value) as MessagingSettings['autoArchiveDays'] })}
                  className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-ink"
                >
                  <option value={0}>Off</option>
                  <option value={30}>30 days</option>
                  <option value={60}>60 days</option>
                  <option value={90}>90 days</option>
                </select>
              }
            />
          </PreferenceGroup>

          {error ? <p role="alert" className="text-sm font-medium text-rose-700">{error}</p> : null}
        </div>
      )}
    </SettingsCard>
  );
}

function PreferenceGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="space-y-3">
      <legend className="mb-1 text-sm font-bold text-ink">{title}</legend>
      {children}
    </fieldset>
  );
}

function ToggleRow({
  Icon,
  title,
  text,
  checked,
  disabled,
  onChange,
}: {
  Icon: LucideIcon;
  title: string;
  text: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <SettingsRow
      Icon={Icon}
      title={title}
      text={text}
      action={
        <button
          type="button"
          role="switch"
          aria-checked={checked}
          aria-label={title}
          disabled={disabled}
          onClick={() => onChange(!checked)}
          className={`relative h-8 w-14 shrink-0 cursor-pointer rounded-full transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-50 ${checked ? 'bg-primary' : 'bg-slate-300'}`}
        >
          <span className={`absolute top-1 h-6 w-6 rounded-full bg-white shadow transition-all ${checked ? 'left-7' : 'left-1'}`} />
        </button>
      }
    />
  );
}
