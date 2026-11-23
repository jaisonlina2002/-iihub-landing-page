import { fireEvent, render, screen } from '@testing-library/react';

import PreferencesCard from '@/features/identity/components/settings/PreferencesCard';

import { DEFAULT_PREFERENCES, formatDate, formatDateTime, getPreferences, resetPreferences, savePreferences } from './preferences';

// 3 Nov 2026, 06:30 UTC = 12:00 in India.
const moment = '2026-11-03T06:30:00Z';

afterEach(() => {
  window.localStorage.clear();
  resetPreferences();
  document.documentElement.style.fontSize = '';
});

describe('display preferences', () => {
  it('start at the defaults, and format a date and time in the chosen zone and style', () => {
    expect(getPreferences()).toEqual(DEFAULT_PREFERENCES);
    savePreferences({ timeZone: 'Asia/Kolkata' });
    expect(formatDate(moment)).toBe('3 Nov 2026');
    expect(formatDateTime(moment)).toBe('3 Nov 2026, 12:00 pm');

    savePreferences({ dateStyle: 'dmy', timeStyle: '24h' });
    expect(formatDateTime(moment)).toBe('03/11/2026, 12:00');
    savePreferences({ dateStyle: 'mdy' });
    expect(formatDate(moment)).toBe('11/03/2026');

    // A different zone moves the clock, and can move the day.
    savePreferences({ timeZone: 'America/Los_Angeles', dateStyle: 'short' });
    expect(formatDateTime(moment)).toBe('2 Nov 2026, 22:30');
  });

  it('never shows "Invalid Date" for a missing or bad value', () => {
    expect(formatDate(null)).toBe('');
    expect(formatDate('not a date')).toBe('');
    expect(formatDateTime(undefined)).toBe('');
  });

  it('falls back to the defaults for saved values it does not know', () => {
    window.localStorage.setItem('iihub:preferences', JSON.stringify({ timeZone: 'Mars/Base', dateStyle: 'x', textSize: 'huge' }));
    resetPreferences();
    window.localStorage.setItem('iihub:preferences', JSON.stringify({ timeZone: 'Mars/Base', dateStyle: 'x', textSize: 'huge' }));
    savePreferences({}); // reads the bad values back through the same checks
    expect(getPreferences()).toEqual(DEFAULT_PREFERENCES);
  });
});

describe('Preferences card', () => {
  it('opens each block on demand, saves each choice as it is made and scales the text', () => {
    render(<PreferencesCard />);

    // Both blocks start closed, so the settings page stays short.
    expect(screen.queryByRole('combobox', { name: 'Time zone' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Large' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /Region & formats/i }));
    expect(screen.getByRole('combobox', { name: 'Language' })).toBeDisabled();

    fireEvent.change(screen.getByRole('combobox', { name: 'Time zone' }), { target: { value: 'Asia/Kolkata' } });
    fireEvent.change(screen.getByRole('combobox', { name: 'Date format' }), { target: { value: 'dmy' } });
    fireEvent.change(screen.getByRole('combobox', { name: 'Time format' }), { target: { value: '24h' } });
    expect(getPreferences()).toMatchObject({ timeZone: 'Asia/Kolkata', dateStyle: 'dmy', timeStyle: '24h' });
    expect(JSON.parse(window.localStorage.getItem('iihub:preferences') ?? '{}')).toMatchObject({ dateStyle: 'dmy' });

    fireEvent.click(screen.getByRole('button', { name: /Text size/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Large' }));
    expect(screen.getByRole('button', { name: 'Large' })).toHaveAttribute('aria-pressed', 'true');
    expect(document.documentElement.style.fontSize).toBe('18px');

    fireEvent.click(screen.getByRole('button', { name: /reset/i }));
    expect(getPreferences()).toEqual(DEFAULT_PREFERENCES);
    expect(document.documentElement.style.fontSize).toBe('');

    fireEvent.click(screen.getByRole('button', { name: /Region & formats/i }));
    expect(screen.queryByRole('combobox', { name: 'Time zone' })).toBeNull();
    expect(screen.getByRole('button', { name: /Region & formats/i })).toHaveAttribute('aria-expanded', 'false');
  });
});
