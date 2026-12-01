export const LANDING_THEME_ROOT_ID = 'landing-theme-root';
export const LANDING_THEME_STORAGE_KEY = 'i2hub:landing-theme';

export type LandingTheme = 'light' | 'dark';

function isLandingTheme(value: unknown): value is LandingTheme {
  return value === 'light' || value === 'dark';
}

export function readLandingTheme(): LandingTheme {
  if (typeof document !== 'undefined') {
    const storedTheme = document
      .getElementById(LANDING_THEME_ROOT_ID)
      ?.getAttribute('data-landing-theme');
    if (isLandingTheme(storedTheme)) return storedTheme;
  }
  if (typeof window !== 'undefined') {
    try {
      const stored = window.localStorage.getItem(LANDING_THEME_STORAGE_KEY);
      if (isLandingTheme(stored)) return stored;
    } catch {
      return 'light';
    }
  }
  return 'light';
}

export function writeLandingTheme(theme: LandingTheme) {
  if (typeof document !== 'undefined') {
    document.getElementById(LANDING_THEME_ROOT_ID)?.setAttribute('data-landing-theme', theme);
  }
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(LANDING_THEME_STORAGE_KEY, theme);
    } catch {
      return;
    }
  }
}

export const LANDING_THEME_BOOTSTRAP = `
try {
  var saved = localStorage.getItem('${LANDING_THEME_STORAGE_KEY}');
  var root = document.getElementById('${LANDING_THEME_ROOT_ID}');
  if (root && (saved === 'dark' || saved === 'light')) {
    root.setAttribute('data-landing-theme', saved);
  }
} catch (error) {}
`;
