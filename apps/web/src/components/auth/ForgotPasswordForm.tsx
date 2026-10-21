'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import AuthCard from './AuthCard';
import { Field } from './AuthField';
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
    <AuthCard
      title="Forgot your password?"
      subtitle={SUBTITLE}
      footerPrompt="Remember your password?"
      footerLinkLabel="Sign in"
      footerLinkHref={loginHref}
    >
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

          {/*
            The identifier travels in the query string: `/reset-password`
            renders the code + new-password form only when it knows which
            account is being recovered, and otherwise falls back to a "request
            a code" card - which would send the person straight back here.
          */}
          <Link
            href={`${resetHref}?identifier=${encodeURIComponent(identifier.trim())}`}
            className="flex w-full items-center justify-center rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white shadow-sm transition-all hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 active:scale-[0.99]"
          >
            Enter the code
          </Link>

          <Link
            href={loginHref}
            className="block text-center text-xs text-slate-500"
          >
            <span className="font-semibold text-indigo-600 hover:text-indigo-700 hover:underline">
              Back to sign in
            </span>
          </Link>
        </div>
      ) : (
        <form
          noValidate
          aria-busy={submitting}
          className="space-y-5"
          onSubmit={handleSubmit}
        >
          <Field
            id="forgot-identifier"
            label="Email or Username"
            type="text"
            autoComplete="username"
            placeholder="Enter your email or username"
            value={identifier}
            error={identifierError}
            required
            onChange={(value) => setIdentifier(value)}
            onBlur={() => setTouched(true)}
          />

          <button
            type="submit"
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white shadow-sm shadow-indigo-500/30 transition-all hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-indigo-400 disabled:shadow-none"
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
    </AuthCard>
  );
}
