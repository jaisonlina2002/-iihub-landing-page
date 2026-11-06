'use client';

import { Bell, Briefcase, CalendarRange, GraduationCap, Mail, Save } from 'lucide-react';
import { useEffect, useState } from 'react';

import {
  fetchNotificationPreferences,
  updateNotificationPreferences,
  type NotificationPreferences,
} from '@/lib/api/notifications';

const OPTIONS = [
  {
    key: 'inApp',
    Icon: Bell,
    title: 'In-app notifications',
    text: 'Show new likes, comments, connections, and system updates under the bell.',
  },
  {
    key: 'emailDigest',
    Icon: Mail,
    title: 'Daily email digest',
    text: 'Send one daily summary of custom matches that are turned on below.',
  },
  {
    key: 'customJobs',
    Icon: Briefcase,
    title: 'Jobs matching my profile',
    text: 'Include jobs matching my skills, job title, and preferred location.',
  },
  {
    key: 'customCity',
    Icon: CalendarRange,
    title: 'Events in my city',
    text: 'Include events in my exact profile city.',
  },
  {
    key: 'customCollege',
    Icon: GraduationCap,
    title: 'Events in my college',
    text: 'Include events from my college or department.',
  },
] as const;

export default function NotificationPreferencesCard() {
  const [preferences, setPreferences] = useState<NotificationPreferences | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchNotificationPreferences()
      .then(setPreferences)
      .catch(() => setError('Notification preferences could not be loaded.'));
  }, []);

  const toggle = (key: keyof NotificationPreferences, value: boolean) => {
    setPreferences((current) => (current ? { ...current, [key]: value } : current));
    setSaved(false);
  };

  const save = async () => {
    if (!preferences) return;
    setSaving(true);
    setError(null);
    try {
      const updated = await updateNotificationPreferences(preferences);
      setPreferences(updated);
      setSaved(true);
    } catch {
      setError('Preferences could not be saved. Try again.');
    } finally {
      setSaving(false);
    }
  };

  if (!preferences) {
    return (
      <div className="space-y-3 py-1">
        {[0, 1, 2].map((index) => (
          <div key={index} className="h-14 animate-pulse rounded-lg bg-slate-100" />
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="divide-y divide-[#e6ecfb]">
        {OPTIONS.map(({ key, Icon, title, text }) => (
          <label key={key} className={`flex items-center justify-between gap-4 py-3.5 first:pt-0 ${saving ? 'opacity-60' : ''}`}>
            <span className="flex min-w-0 items-start gap-3.5">
              <Icon className="mt-0.5 h-5 w-5 shrink-0 text-[#565e74]" strokeWidth={1.8} aria-hidden="true" />
              <span className="min-w-0">
                <span className="block text-[15px] font-semibold text-[#0b1c30]">{title}</span>
                <span className="mt-1 block text-[13px] leading-5 text-[#565e74]">{text}</span>
              </span>
            </span>
            <input
              type="checkbox"
              aria-label={title}
              checked={preferences[key]}
              disabled={saving}
              onChange={(event) => toggle(key, event.target.checked)}
              className="mt-1 h-5 w-5 shrink-0 cursor-pointer accent-[#3525cd] disabled:cursor-wait"
            />
          </label>
        ))}
      </div>

      {error ? (
        <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
          {error}
        </p>
      ) : null}
      {saved ? (
        <p role="status" className="text-sm font-semibold text-[#128807]">Preferences saved.</p>
      ) : null}
      <button
        type="button"
        onClick={() => void save()}
        disabled={saving}
        className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl bg-[#3525cd] px-5 text-sm font-bold text-white transition-colors hover:bg-[#2b1ea8] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3525cd] disabled:cursor-not-allowed disabled:opacity-50"
      >
        <Save className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
        {saving ? 'Saving…' : 'Save notification preferences'}
      </button>
    </div>
  );
}
