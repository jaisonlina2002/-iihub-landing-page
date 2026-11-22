'use client';

import { useEffect } from 'react';

import { applyPreferences, getPreferences, PREFERENCES_EVENT } from '@/shared/utils/preferences';

/** Applies the saved text size on every page, and again when it changes. Renders nothing. */
export default function PreferencesApplier() {
  useEffect(() => {
    const apply = () => applyPreferences(getPreferences());
    apply();
    window.addEventListener(PREFERENCES_EVENT, apply);
    return () => window.removeEventListener(PREFERENCES_EVENT, apply);
  }, []);
  return null;
}
