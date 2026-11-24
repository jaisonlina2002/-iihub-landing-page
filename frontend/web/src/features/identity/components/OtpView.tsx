'use client';

import type {
  ClipboardEvent,
  FormEvent,
  KeyboardEvent,
} from 'react';
import { useState } from 'react';
import AuthAnimation from './AuthAnimation';
import SignupShell from './SignupShell';
import BackButton from '@/shared/ui/BackButton';

export interface OtpViewProps {
  title?: string;
  subtitle?: string;
  /** Masked destination shown above the boxes. */
  destination?: string;
  /**
   * Controlled digits, one entry per box. Pass `digits` together with
   * `onDigitChange` to drive the boxes from `useOtpTimer`. Omit both and the
   * component keeps its own state, exactly as before.
   */
  digits?: string[];
  onDigitChange?: (index: number, value: string) => void;
  onDigitKeyDown?: (
    index: number,
    event: KeyboardEvent<HTMLInputElement>
  ) => void;
  onDigitPaste?: (
    index: number,
    event: ClipboardEvent<HTMLInputElement>
  ) => void;
  /** Callback ref for a box: `ref={inputRef(index)}`. */
  inputRef?: (index: number) => (node: HTMLInputElement | null) => void;
  /** Countdown text, e.g. `00:59`. */
  resendIn?: string;
  /** Keeps Resend locked while the countdown runs. */
  resendDisabled?: boolean;
  /** Called with the 6-digit code. */
  onSubmit?: (otp: string) => void | Promise<void>;
  onResend?: () => void | Promise<void>;
  /** Shows the spinner and swaps the label to `Verifying...`. */
  loading?: boolean;
  /** Blocks submit, e.g. while the account is locked. */
  disabled?: boolean;
  /** Where Back goes when there is no earlier page in this visit: the sign-in or sign-up screen this code belongs to. */
  backHref?: string;
  /** Banner text, rendered with `role="alert"`. */
  error?: string | null;
  /**
   * Attempts still available. Rendered only when supplied, because the
   * M2-4-03 contract does not return it yet - the backend has to start
   * sending `attemptsRemaining` before this can show a real number.
   */
  attemptsLeft?: number;
}

/**
 * The verification-code screen: one centred card on the sign-up backdrop,
 * with the verification animation on top, six large digit boxes, and the
 * resend and verify controls below. Sized to fit one screen without scrolling.
 */
export default function OtpView({
  title = 'Verify your account',
  subtitle = 'Enter the 6-digit code we sent you.',
  destination = 'user@***.com',
  digits,
  onDigitChange,
  onDigitKeyDown,
  onDigitPaste,
  inputRef,
  resendIn = '00:59',
  resendDisabled = false,
  onSubmit,
  onResend,
  loading = false,
  disabled = false,
  backHref = '/login',
  error,
  attemptsLeft,
}: OtpViewProps) {
  const [internalDigits, setInternalDigits] = useState<string[]>(() =>
    Array.from({ length: 6 }, () => '')
  );

  const isControlled = digits !== undefined;
  const value = isControlled ? digits : internalDigits;

  function handleChange(index: number, raw: string) {
    if (isControlled) {
      onDigitChange?.(index, raw);
      return;
    }

    const digit = raw.replace(/\D/g, '').slice(-1);
    setInternalDigits((previous) => {
      const next = [...previous];
      next[index] = digit;
      return next;
    });
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onSubmit?.(value.join(''));
  }

  const isSubmitDisabled = disabled || loading;

  return (
    <SignupShell
      footerPrompt="Wrong details?"
      footerLinkLabel="Start over"
      footerLinkHref="/signup"
    >
      <div className="mb-2">
        <BackButton fallback={backHref} />
      </div>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="flex flex-col items-center text-center">
          {/* The animation shrinks on short screens so the card never scrolls. */}
          <div className="mb-4 h-36 w-36 scale-[1.7] [@media(max-height:700px)]:h-24 [@media(max-height:700px)]:w-24 [@media(max-height:700px)]:scale-[1.5]">
            <AuthAnimation animation="otp" fill />
          </div>

          <h1 className="font-heading text-xl font-extrabold tracking-tight text-slate-900">
            {title}
          </h1>
          <p className="mt-0.5 text-sm text-slate-500">{subtitle}</p>

          <p className="mt-2 max-w-full truncate rounded-full bg-brand-mist px-3 py-1 text-xs text-slate-600">
            Sent to{' '}
            <span className="font-semibold text-brand-navy">{destination}</span>
          </p>
        </div>

        {/* OTP boxes */}
        <div className="flex justify-center gap-2 sm:gap-2.5">
          {value.map((digit, index) => (
            <input
              key={index}
              ref={inputRef?.(index)}
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={1}
              value={digit}
              onChange={(event) => handleChange(index, event.target.value)}
              onKeyDown={(event) => onDigitKeyDown?.(index, event)}
              onPaste={(event) => onDigitPaste?.(index, event)}
              className={`h-12 w-10 rounded-xl border-2 text-center text-xl font-bold text-brand-navy outline-none transition-all focus:border-brand-navy focus:bg-white focus:ring-4 focus:ring-brand-navy/10 sm:h-14 sm:w-12 ${
                digit
                  ? 'border-brand-navy/40 bg-brand-mist'
                  : 'border-slate-200 bg-slate-50'
              }`}
              aria-label={`OTP digit ${index + 1}`}
            />
          ))}
        </div>

        {/* Code validity + attempts, above resend so the constraint is read
            before trying again. */}
        <p className="text-center text-xs text-slate-500">
          This code is valid for{' '}
          <span className="font-semibold text-slate-800">10 minutes</span>
          {attemptsLeft !== undefined ? (
            <>
              {' '}
              &middot;{' '}
              <span role="status">
                <span className="font-semibold text-slate-800">
                  {attemptsLeft}
                </span>{' '}
                {attemptsLeft === 1 ? 'attempt' : 'attempts'} left
              </span>
            </>
          ) : null}
        </p>

        {error ? (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm font-medium text-rose-700"
          >
            {error}
          </div>
        ) : null}

        <button
          type="submit"
          disabled={isSubmitDisabled}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand-navy px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-brand-navy/25 transition-all hover:-translate-y-px hover:bg-brand-ink focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-orange/40 active:translate-y-0 active:scale-[0.99] disabled:translate-y-0 disabled:cursor-not-allowed disabled:bg-brand-navy/50 disabled:shadow-none"
        >
          {loading && (
            <svg
              className="h-4 w-4 animate-spin text-white"
              xmlns="http://www.w3.org/2000/svg"
              fill="none"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <circle
                className="opacity-25"
                cx="12"
                cy="12"
                r="10"
                stroke="currentColor"
                strokeWidth="4"
              />
              <path
                className="opacity-75"
                fill="currentColor"
                d="M4 12a8 8 0 018-8v8H4z"
              />
            </svg>
          )}

          <span>{loading ? 'Verifying...' : 'Verify & Proceed'}</span>
        </button>

        {/* Resend OTP */}
        <div className="flex items-center justify-center gap-2 text-sm text-slate-500">
          <span>
            Didn&apos;t get it? Resend in{' '}
            <span className="tabular-nums text-slate-700">{resendIn}</span>
          </span>
          <button
            type="button"
            onClick={onResend}
            disabled={resendDisabled}
            className="rounded font-semibold text-orange-700 underline-offset-4 hover:text-orange-800 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:text-slate-400 disabled:no-underline"
          >
            Resend OTP
          </button>
        </div>
      </form>
    </SignupShell>
  );
}

export { OtpView };
