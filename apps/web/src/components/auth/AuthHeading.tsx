import type { ReactNode } from 'react';

interface AuthHeadingProps {
  /** SVG path data (24x24 viewBox) for the icon tile. */
  icon: string;
  /** An animation shown instead of the icon tile (`<AuthAnimation fill />`). */
  visual?: ReactNode;
  /** `sm` for forms that are already tall. */
  visualSize?: 'md' | 'sm';
  title: string;
  subtitle?: ReactNode;
  /** Left-align (long text pages) instead of centring. */
  align?: 'center' | 'start';
}

/**
 * The heading used on every sign-up-style screen: a navy icon tile, a bold
 * title and one supporting line. Keeps those screens looking like one family.
 * The tile and the subtitle are hidden on very short screens so a card never
 * has to scroll the page.
 */
export default function AuthHeading({
  icon,
  visual,
  visualSize = 'md',
  title,
  subtitle,
  align = 'center',
}: AuthHeadingProps) {
  const centred = align === 'center';

  return (
    <header
      className={`mb-4 flex ${
        centred ? 'flex-col items-center text-center' : 'items-center gap-4'
      }`}
    >
      {visual ? (
        <div
          className={`mb-1 shrink-0 ${
            visualSize === 'sm'
              ? 'h-24 w-24 [@media(max-height:760px)]:h-20 [@media(max-height:760px)]:w-20 [@media(max-height:660px)]:hidden'
              : 'h-36 w-36 [@media(max-height:700px)]:h-24 [@media(max-height:700px)]:w-24 [@media(max-height:620px)]:hidden'
          }`}
        >
          {visual}
        </div>
      ) : (
        <span
          className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-navy to-[#0b52bd] text-white shadow-lg shadow-brand-navy/30 ${
            centred ? 'mb-2 [@media(max-height:660px)]:hidden' : ''
          }`}
        >
          <svg viewBox="0 0 24 24" className="h-6 w-6" fill="currentColor" aria-hidden="true">
            <path d={icon} />
          </svg>
        </span>
      )}
      <div className="min-w-0">
        <h1 className="font-heading text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">
          {title}
        </h1>
        {subtitle ? (
          <p className="mt-0.5 text-sm text-slate-500">{subtitle}</p>
        ) : null}
      </div>
    </header>
  );
}

/** Icon paths shared by the screens above. */
export const ICONS = {
  check:
    'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm-1.2 14.4-4-4 1.4-1.4 2.6 2.6 5-5 1.4 1.4-6.4 6.4z',
  lock:
    'M12 2a5 5 0 0 1 5 5v3h1a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h1V7a5 5 0 0 1 5-5zm0 2a3 3 0 0 0-3 3v3h6V7a3 3 0 0 0-3-3zm0 10a2 2 0 0 0-1 3.7V19h2v-1.3A2 2 0 0 0 12 14z',
  key:
    'M7 14a5 5 0 1 1 4.9-6H22v4h-2v3h-4v-3h-4.1A5 5 0 0 1 7 14zm0-2a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  user:
    'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm0 2c-3.3 0-8 1.7-8 5v1h16v-1c0-3.3-4.7-5-8-5z',
  shield:
    'M12 2 4 5v6c0 5 3.4 9.7 8 11 4.6-1.3 8-6 8-11V5l-8-3zm-1 14-3-3 1.4-1.4L11 13.2l4.6-4.6L17 10l-6 6z',
  doc:
    'M6 2h8l6 6v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zm7 1.5V9h5.5L13 3.5zM8 13h8v2H8v-2zm0 4h8v2H8v-2z',
  sparkle:
    'M12 2l2.4 6.6L21 11l-6.6 2.4L12 20l-2.4-6.6L3 11l6.6-2.4L12 2z',
} as const;
