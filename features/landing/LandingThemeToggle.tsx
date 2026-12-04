'use client';

import { useEffect, useState } from 'react';
import { MoonStar, Sun } from 'lucide-react';

import {
  LANDING_THEME_ROOT_ID,
  readLandingTheme,
  writeLandingTheme,
  type LandingTheme,
} from './landingTheme';

export default function LandingThemeToggle() {
  const [theme, setTheme] = useState<LandingTheme>('light');

  useEffect(() => {
    const root = document.getElementById(LANDING_THEME_ROOT_ID);
    const syncTheme = () => setTheme(readLandingTheme());
    const observer = new MutationObserver(syncTheme);
    if (root) {
      observer.observe(root, { attributes: true, attributeFilter: ['data-landing-theme'] });
    }
    syncTheme();
    return () => observer.disconnect();
  }, []);

  function toggleTheme() {
    const next: LandingTheme = readLandingTheme() === 'dark' ? 'light' : 'dark';
    writeLandingTheme(next);
    setTheme(next);
  }

  return (
    <button
      type="button"
      role="switch"
      aria-checked={theme === 'dark'}
      aria-label="Dark mode"
      onClick={toggleTheme}
      className="ihub-theme-toggle"
    >
      <span className="ihub-theme-track-icons" aria-hidden="true">
        <span className="ihub-theme-track-icon ihub-theme-sun"><Sun /></span>
        <span className="ihub-theme-track-icon ihub-theme-moon"><MoonStar /></span>
      </span>
      <span className="ihub-theme-thumb" aria-hidden="true">
        <span className="ihub-theme-thumb-icon ihub-theme-sun"><Sun /></span>
        <span className="ihub-theme-thumb-icon ihub-theme-moon"><MoonStar /></span>
      </span>
    </button>
  );
}
