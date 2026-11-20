'use client';

import { useEffect, useState } from 'react';

/**
 * Display preferences: time zone, date and time style, and text size. They are
 * kept in this browser only (localStorage), so they do not follow a person to
 * another device, and they change how things are shown, never what is stored.
 * Anything unreadable or unknown falls back to the default.
 */

export type DateStyle = 'short' | 'dmy' | 'mdy';
export type TimeStyle = '12h' | '24h';
export type TextSize = 'small' | 'default' | 'large';

export interface Preferences {
  /** An IANA zone such as "Asia/Kolkata", or "auto" for the device's own. */
  timeZone: string;
  dateStyle: DateStyle;
  timeStyle: TimeStyle;
  textSize: TextSize;
}

export const DEFAULT_PREFERENCES: Preferences = {
  timeZone: 'auto',
  dateStyle: 'short',
  timeStyle: '12h',
  textSize: 'default',
};

export const PREFERENCES_EVENT = 'iihub:preferences-changed';
const KEY = 'iihub:preferences';

export const DATE_STYLES: readonly { value: DateStyle; label: string }[] = [
  { value: 'short', label: 'Day Month Year' },
  { value: 'dmy', label: 'DD/MM/YYYY' },
  { value: 'mdy', label: 'MM/DD/YYYY' },
];

export const TIME_STYLES: readonly { value: TimeStyle; label: string }[] = [
  { value: '12h', label: '12-hour' },
  { value: '24h', label: '24-hour' },
];

export const TEXT_SIZES: readonly { value: TextSize; label: string; px: number }[] = [
  { value: 'small', label: 'Small', px: 15 },
  { value: 'default', label: 'Default', px: 16 },
  { value: 'large', label: 'Large', px: 18 },
];

export const TIME_ZONES: readonly { value: string; label: string }[] = [
  { value: 'auto', label: 'Automatic (this device)' },
  { value: 'Asia/Kolkata', label: 'India (IST)' },
  { value: 'Asia/Dubai', label: 'Dubai (GST)' },
  { value: 'Asia/Singapore', label: 'Singapore (SGT)' },
  { value: 'Europe/London', label: 'London (GMT/BST)' },
  { value: 'Europe/Berlin', label: 'Central Europe (CET)' },
  { value: 'America/New_York', label: 'New York (ET)' },
  { value: 'America/Los_Angeles', label: 'Los Angeles (PT)' },
  { value: 'UTC', label: 'UTC' },
];

const isTimeZone = (zone: string) => {
  try {
    new Intl.DateTimeFormat('en', { timeZone: zone });
    return true;
  } catch {
    return false;
  }
};

let cache: Preferences | null = null;

/** The saved preferences, with every field checked. Defaults on the server and when nothing is saved. */
export function getPreferences(): Preferences {
  if (typeof window === 'undefined') return DEFAULT_PREFERENCES;
  if (cache) return cache;
  let raw: Partial<Preferences> = {};
  try {
    raw = JSON.parse(window.localStorage.getItem(KEY) ?? '{}') as Partial<Preferences>;
  } catch {
    raw = {};
  }
  cache = {
    timeZone: typeof raw.timeZone === 'string' && (raw.timeZone === 'auto' || isTimeZone(raw.timeZone)) ? raw.timeZone : DEFAULT_PREFERENCES.timeZone,
    dateStyle: DATE_STYLES.some((s) => s.value === raw.dateStyle) ? (raw.dateStyle as DateStyle) : DEFAULT_PREFERENCES.dateStyle,
    timeStyle: TIME_STYLES.some((s) => s.value === raw.timeStyle) ? (raw.timeStyle as TimeStyle) : DEFAULT_PREFERENCES.timeStyle,
    textSize: TEXT_SIZES.some((s) => s.value === raw.textSize) ? (raw.textSize as TextSize) : DEFAULT_PREFERENCES.textSize,
  };
  return cache;
}

/** Text size is the root font size, and the whole site is sized in rem, so everything scales with it. */
export function applyPreferences(preferences: Preferences) {
  if (typeof document === 'undefined') return;
  const size = TEXT_SIZES.find((s) => s.value === preferences.textSize) ?? TEXT_SIZES[1];
  document.documentElement.style.fontSize = size.value === 'default' ? '' : `${size.px}px`;
}

export function savePreferences(partial: Partial<Preferences>): Preferences {
  cache = null;
  const next = { ...getPreferences(), ...partial };
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Storage can be blocked; the choice still applies until the page is closed.
  }
  cache = null;
  cache = next;
  applyPreferences(next);
  window.dispatchEvent(new Event(PREFERENCES_EVENT));
  return next;
}

export function resetPreferences(): Preferences {
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    // nothing to clear
  }
  cache = DEFAULT_PREFERENCES;
  applyPreferences(DEFAULT_PREFERENCES);
  window.dispatchEvent(new Event(PREFERENCES_EVENT));
  return DEFAULT_PREFERENCES;
}

const DATE_PARTS: Record<DateStyle, { locale: string; options: Intl.DateTimeFormatOptions }> = {
  short: { locale: 'en-IN', options: { day: 'numeric', month: 'short', year: 'numeric' } },
  dmy: { locale: 'en-GB', options: { day: '2-digit', month: '2-digit', year: 'numeric' } },
  mdy: { locale: 'en-US', options: { day: '2-digit', month: '2-digit', year: 'numeric' } },
};

function toDate(value: string | number | Date | null | undefined): Date | null {
  if (value === null || value === undefined || value === '') return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** "3 Nov 2026" (or the chosen style), in the chosen time zone; empty for a missing or invalid value. */
export function formatDate(value: string | number | Date | null | undefined, preferences: Preferences = getPreferences()): string {
  const date = toDate(value);
  if (!date) return '';
  const { locale, options } = DATE_PARTS[preferences.dateStyle];
  return date.toLocaleDateString(locale, { ...options, timeZone: preferences.timeZone === 'auto' ? undefined : preferences.timeZone });
}

/** The date and the time, e.g. "3 Nov 2026, 12:07 pm"; empty for a missing or invalid value. */
export function formatDateTime(value: string | number | Date | null | undefined, preferences: Preferences = getPreferences()): string {
  const date = toDate(value);
  if (!date) return '';
  const time = date.toLocaleTimeString('en-IN', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: preferences.timeStyle === '12h',
    timeZone: preferences.timeZone === 'auto' ? undefined : preferences.timeZone,
  });
  return `${formatDate(date, preferences)}, ${time}`;
}

/** The current preferences, kept up to date when they change here or in another tab. */
export function usePreferences(): Preferences {
  const [preferences, setPreferences] = useState<Preferences>(DEFAULT_PREFERENCES);
  useEffect(() => {
    const sync = () => {
      cache = null;
      setPreferences(getPreferences());
    };
    sync();
    window.addEventListener(PREFERENCES_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(PREFERENCES_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);
  return preferences;
}
