/**
 * Names a device by browser and operating-system FAMILY, never by version
 * (M2-6-12A): "Chrome on Windows", "Safari on iPhone", "Edge on Android".
 *
 * The version is deliberately dropped. A version is a fingerprint: combined
 * with anything else it narrows a person down, and the person only needs to
 * recognise their own device. The master doc puts device data outside
 * Postgres, but this label is what a person sees, so it has to say which
 * browser it is - just not which version.
 */

/** Shown when the user-agent says nothing we recognise. */
export const UNKNOWN_DEVICE_LABEL = 'Unknown device';

const BROWSERS: ReadonlyArray<{ pattern: RegExp; name: string }> = [
  // Order matters: several browsers claim to be Chrome, so the more specific
  // ones are checked first.
  { pattern: /\bEdg[A-Z]?\/|\bEdge\//i, name: 'Edge' },
  { pattern: /\bOPR\/|\bOpera\//i, name: 'Opera' },
  { pattern: /\bSamsungBrowser\//i, name: 'Samsung Internet' },
  { pattern: /\bCriOS\//i, name: 'Chrome' },
  { pattern: /\bFxiOS\//i, name: 'Firefox' },
  { pattern: /\bChrome\//i, name: 'Chrome' },
  { pattern: /\bFirefox\//i, name: 'Firefox' },
  { pattern: /\bVersion\/.*\bSafari\//i, name: 'Safari' },
  { pattern: /\bSafari\//i, name: 'Safari' },
  { pattern: /\bMSIE\b|\bTrident\//i, name: 'Internet Explorer' },
];

const SYSTEMS: ReadonlyArray<{ pattern: RegExp; name: string }> = [
  { pattern: /\bWindows\b/i, name: 'Windows' },
  { pattern: /\biPhone\b|\biPad\b|\biPod\b/i, name: 'iOS' },
  { pattern: /\bAndroid\b/i, name: 'Android' },
  { pattern: /\bCrOS\b/i, name: 'ChromeOS' },
  { pattern: /\bMac OS X\b|\bMacintosh\b/i, name: 'macOS' },
  { pattern: /\bLinux\b|\bX11\b/i, name: 'Linux' },
];

/**
 * The device label for a user-agent string.
 *
 * A missing or unrecognised user-agent gives "Unknown device" rather than an
 * empty string, so the screen never shows a blank row and never guesses.
 */
export function deviceLabel(userAgent: string | undefined | null): string {
  const ua = (userAgent ?? '').trim();
  if (!ua) return UNKNOWN_DEVICE_LABEL;

  const browser = BROWSERS.find((b) => b.pattern.test(ua))?.name;
  const system = SYSTEMS.find((s) => s.pattern.test(ua))?.name;

  if (browser && system) return `${browser} on ${system}`;
  if (browser) return browser;
  if (system) return system;
  return UNKNOWN_DEVICE_LABEL;
}
