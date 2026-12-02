'use client';

import { useEffect, useState } from 'react';

import { readLandingTheme, writeLandingTheme, type LandingTheme } from './landingTheme';

const FOCUS =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600';

export default function LandingThemeToggle() {
  const [theme, setTheme] = useState<LandingTheme>('light');

  useEffect(() => {
    setTheme(readLandingTheme());
  }, []);

  function toggleTheme() {
    const next: LandingTheme = readLandingTheme() === 'dark' ? 'light' : 'dark';
    writeLandingTheme(next);
    setTheme(next);
  }

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={
        theme === 'dark'
          ? 'Switch landing page to light mode'
          : 'Switch landing page to dark mode'
      }
      className={`inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full border border-slate-200 bg-slate-50 text-slate-600 transition-colors hover:border-slate-400 hover:bg-slate-100 hover:text-slate-900 motion-reduce:transition-none ${FOCUS}`}
    >
      <svg
        data-landing-theme-icon="sun"
        viewBox="0 0 24 24"
        className="h-4 w-4"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
      </svg>
      <svg
        data-landing-theme-icon="moon"
        viewBox="0 0 24 24"
        className="h-4 w-4"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M21 12.79A9 9 0 1 1 11.21 3a7 7 0 0 0 9.79 9.79Z" />
      </svg>
    </button>
  );
}
