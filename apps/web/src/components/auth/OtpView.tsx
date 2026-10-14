'use client';

import type {
  ClipboardEvent,
  FormEvent,
  KeyboardEvent,
} from 'react';
import { useState } from 'react';
import AuthCard from './AuthCard';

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
    /** Banner text, rendered with `role="alert"`. */
  error?: string | null;
  /**
   * Attempts still available. Rendered only when supplied, because the
   * M2-4-03 contract does not return it yet - the backend has to start
   * sending `attemptsRemaining` before this can show a real number.
   */
  attemptsLeft?: number;
}

export default function OtpView({
  title = 'Verify Your Account',
  subtitle = 'Enter the 6-digit OTP sent to your registered contact.',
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
    <AuthCard title={title} subtitle={subtitle}>
      <form onSubmit={handleSubmit} className="space-y-5">
        {/* OTP Destination */}
        <p className="text-center text-xs text-slate-500">
          Sent to{' '}
          <span className="font-semibold text-slate-700">
            {destination}
          </span>
        </p>

        {/* OTP Boxes */}
        <div className="flex justify-center gap-2 sm:gap-3">
          {value.map((digit, index) => (
            <input
              key={index}
              ref={inputRef?.(index)}
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={1}
              value={digit}
              onChange={(event) =>
                handleChange(index, event.target.value)
              }
              onKeyDown={(event) => onDigitKeyDown?.(index, event)}
              onPaste={(event) => onDigitPaste?.(index, event)}
              className="h-11 w-10 rounded-xl border border-slate-300 text-center text-lg font-semibold text-slate-900 transition-colors outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10 sm:h-12 sm:w-12"
              aria-label={`OTP digit ${index + 1}`}
            />
          ))}
        </div>

                {/* Code validity + attempts. Shown above resend so the user reads
            the constraint before they try again. */}
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-center text-xs text-slate-600">
          <p>
            This code is valid for{' '}
            <span className="font-semibold text-slate-800">10 minutes</span>.
          </p>

          {attemptsLeft !== undefined && (
            <p className="mt-1" role="status">
              <span className="font-semibold text-slate-800">
                {attemptsLeft}
              </span>{' '}
              {attemptsLeft === 1 ? 'attempt' : 'attempts'} left
            </p>
          )}
        </div>

        {/* Resend OTP */}
        <div className="text-center text-sm text-slate-500">
          <p>
            Resend in <span className="font-mono">{resendIn}</span>
          </p>

          <button
            type="button"
            onClick={onResend}
            disabled={resendDisabled}
            className="mt-1 font-medium text-indigo-600 underline hover:text-indigo-700 disabled:cursor-not-allowed disabled:text-slate-400 disabled:no-underline"
          >
            Resend OTP
          </button>
        </div>

        {/* Error Message */}
        {error ? (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm font-medium text-rose-700"
          >
            {error}
          </div>
        ) : null}

        {/* Verify Button */}
        <button
          type="submit"
          disabled={isSubmitDisabled}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white shadow-sm shadow-indigo-500/30 transition-all hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-indigo-400 disabled:shadow-none"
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

          <span>
            {loading ? 'Verifying...' : 'Verify & Proceed'}
          </span>
        </button>
      </form>
    </AuthCard>
  );
}

export { OtpView };