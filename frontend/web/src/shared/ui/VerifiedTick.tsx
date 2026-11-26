/**
 * The small verified tick beside a name.
 *
 * For a person it means "has proved an institution or work email" (the
 * server's `verified`, never set by the client); for an organisation page it
 * is the platform's own verification. It is a display mark only.
 *
 * Not colour alone: it is a distinct shape, announced as "Verified", with a
 * tooltip that says what was verified.
 */

/** Under the email field on sign-up, and in Settings -> Emails. */
export const VERIFIED_EMAIL_HINT = 'Use your institution or work email to get a verified ✓ badge.';

const SIZES = { sm: 'h-3.5 w-3.5', md: 'h-[17px] w-[17px]', lg: 'h-5 w-5' } as const;

export interface VerifiedTickProps {
  size?: keyof typeof SIZES;
  /** What was verified, shown as the tooltip. */
  title?: string;
  className?: string;
}

export default function VerifiedTick({ size = 'sm', title = 'Verified work email', className = '' }: VerifiedTickProps) {
  return (
    <span
      role="img"
      aria-label="Verified"
      title={title}
      data-testid="verified-tick"
      className={`inline-flex shrink-0 text-[#128807] ${className}`}
    >
      <svg viewBox="0 0 24 24" className={SIZES[size]} fill="currentColor" aria-hidden="true" focusable="false">
        <path d="M23 12l-2.44-2.79.34-3.69-3.61-.82-1.89-3.2L12 2.96 8.6 1.5 6.71 4.69 3.1 5.5l.34 3.7L1 12l2.44 2.79-.34 3.7 3.61.82L8.6 22.5l3.4-1.47 3.4 1.46 1.89-3.19 3.61-.82-.34-3.69L23 12zm-12.91 4.72l-3.8-3.81 1.48-1.48 2.32 2.33 5.85-5.87 1.48 1.48-7.33 7.35z" />
      </svg>
    </span>
  );
}
