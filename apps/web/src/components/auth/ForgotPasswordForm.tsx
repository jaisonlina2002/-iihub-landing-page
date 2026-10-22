'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { Field } from './AuthField';
import SignupShell from './SignupShell';
import { forgotPassword } from '@/lib/api/auth';
import {
  RECOVERY_CONFIRMATION_MESSAGE,
  sanitizeRecoveryError,
  validateIdentifier,
} from '@/lib/validation/auth';

export interface ForgotPasswordFormProps {
  /** Where "Remember your password?" goes. */
  loginHref?: string;
  /** Where "Enter the code" goes once a code has been requested. */
  resetHref?: string;
}

const SUBTITLE =
  'Enter the email address or username on your account and we will send a verification code.';

/**
 * Password recovery request (M2-4-09).
 *
 * SECURITY: the response must not reveal whether an account exists. The
 * screen therefore shows `RECOVERY_CONFIRMATION_MESSAGE` for every HTTP
 * outcome - known identifier, unknown identifier, malformed identifier and
 * rate-limited all produce the identical sentence. `sanitizeRecoveryError`
 * owns that rule and is unit-tested, so the form cannot accidentally start
 * branching on the status.
 */
export default function ForgotPasswordForm({
  loginHref = '/login',
  resetHref = '/reset-password',
}: ForgotPasswordFormProps) {
  const [identifier, setIdentifier] = useState('');
  const [touched, setTouched] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const identifierError = touched ? validateIdentifier(identifier) : undefined;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const error = validateIdentifier(identifier);
    if (error) {
      setTouched(true);
      return;
    }

    setSubmitting(true);
    try {
      await forgotPassword({ identifier: identifier.trim() });
      setMessage(RECOVERY_CONFIRMATION_MESSAGE);
    } catch (failure) {
      // Deliberately the same sentence for "account not found".
      setMessage(sanitizeRecoveryError(failure));
    } finally {
      // Set for both branches: the user is told to look for a code either
      // way, and only a dead connection stops the flow.
      setSent(true);
      setSubmitting(false);
    }
  }

  return (
    <SignupShell
      footerPrompt="Remember your password?"
      footerLinkLabel="Sign in"
      footerLinkHref={loginHref}
    >
      <div className="mb-4 flex flex-col items-center text-center">
        {/* Animated artwork; shrinks on short screens so the card never scrolls. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/forgot-password.svg"
          alt=""
          aria-hidden="true"
          className="mb-2 h-52 w-auto [@media(max-height:680px)]:h-36 [@media(max-height:600px)]:h-24"
        />
        <h1 className="font-heading text-xl font-extrabold tracking-tight text-slate-900">
          Forgot your password?
        </h1>
        <p className="mt-0.5 text-sm text-slate-500">{SUBTITLE}</p>
      </div>

      {sent ? (
        /* role="status" rather than "alert": this is expected news, not a
           failure, so screen readers announce it without interrupting. */
        <div className="space-y-5">
          <p
            role="status"
            className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm font-medium text-emerald-800"
          >
            {message}
          </p>

          <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-sm text-slate-600">
            <p>
              Codes are valid for{' '}
              <span className="font-semibold text-slate-800">10 minutes</span>.
              Check your spam folder if it has not arrived.
            </p>
          </div>

          <Link
            href={resetHref}
            className="flex w-full items-center justify-center rounded-xl bg-brand-navy px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-brand-navy/25 transition-all hover:-translate-y-px hover:bg-brand-ink focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-orange/40 active:translate-y-0 active:scale-[0.99]"
          >
            Enter the code
          </Link>

          <Link
            href={loginHref}
            className="block text-center text-xs text-slate-500"
          >
            <span className="font-semibold text-orange-700 hover:text-orange-800 hover:underline">
              Back to sign in
            </span>
          </Link>
        </div>
      ) : (
        <form
          noValidate
          aria-busy={submitting}
          className="space-y-4"
          onSubmit={handleSubmit}
        >
          <Field
            id="forgot-identifier"
            label="Email or Username"
            type="text"
            autoComplete="username"
            placeholder="you@institute.ac.in or your username"
            value={identifier}
            error={identifierError}
            required
            onChange={(value) => setIdentifier(value)}
            onBlur={() => setTouched(true)}
          />

          <button
            type="submit"
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand-navy px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-brand-navy/25 transition-all hover:-translate-y-px hover:bg-brand-ink focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-orange/40 active:translate-y-0 active:scale-[0.99] disabled:translate-y-0 disabled:cursor-not-allowed disabled:bg-brand-navy/50 disabled:shadow-none"
          >
            {submitting ? (
              <>
                <svg
                  aria-hidden="true"
                  className="h-3.5 w-3.5 animate-spin"
                  viewBox="0 0 24 24"
                  fill="none"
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
                    d="M4 12a8 8 0 0 1 8-8V4a8 8 0 0 0-8 8z"
                    fill="currentColor"
                  />
                </svg>
                Sending...
              </>
            ) : (
              'Send verification code'
            )}
          </button>

          <p className="text-center text-xs text-slate-500">
            No longer have access to this account? Contact your organisation
            administrator.
          </p>
        </form>
      )}
    </SignupShell>
  );
}
