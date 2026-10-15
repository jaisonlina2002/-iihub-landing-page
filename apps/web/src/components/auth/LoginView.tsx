'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import AuthCard from './AuthCard';
import AuthVisual from './AuthVisual';
import GoogleSignupButton from './GoogleSignupButton';
import { Field } from './AuthField';
import {
  hasErrors,
  sanitizeLoginError,
  validateLogin,
} from '@/lib/validation/auth';

export interface LoginValues {
  /**
   * Whatever was typed into the single "Email or Username" box. The API
   * still names its field `email`, so `LoginForm` is the place that maps it
   * across — see the note there.
   */
  identifier: string;
  password: string;
  rememberMe: boolean;
}

export interface LoginViewProps {
  /**
   * Called with the raw form values once they pass client validation.
   * Wire it to `AuthApi.login`. The button shows its loading state while the
   * returned promise is pending, and a banner shows `sanitizeErrorMessage`
   * if it rejects.
   */
  onSubmit?: (values: LoginValues) => void | Promise<void>;
  /** Where `Forgot Password?` goes. */
  forgotPasswordHref?: string;
  /** Where `Create an account` goes. */
  signupHref?: string;
  /** Renders the `Session Expired` banner above the form. */
  sessionExpired?: boolean;
  /** Renders the `Account verified` success banner above the form. */
  verified?: boolean;
  /**
   * Renders the `pending approval` notice.
   *
   * The OTP screen sends `*_admin` accounts here, because the backend blocks
   * sign-in for every non-active account state — so instead of landing on
   * `/welcome` they are told plainly that an administrator has to approve
   * them first.
   */
  pendingApproval?: boolean;
  /**
   * Set when the user arrives from an aborted Google round-trip. Renders an
   * inline banner explaining that nothing was signed in, so the cancel path
   * never lands on a silent screen.
   */
  googleNotice?: 'cancelled' | 'failed' | null;
}

const SUBTITLE =
  'Access your verified project repository, token ledger, and Circle connections.';

const VISUAL_TITLE = 'Welcome back';
const VISUAL_SUBTITLE =
  'Sign in to pick up your projects, tokens and Circle connections exactly where you left them.';

export default function LoginView({
  onSubmit,
  forgotPasswordHref = '/forgot-password',
  signupHref = '/signup',
  sessionExpired = false,
  verified = false,
  pendingApproval = false,
  googleNotice = null,
}: LoginViewProps) {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  const [touched, setTouched] = useState({
    identifier: false,
    password: false,
  });
  const [showErrors, setShowErrors] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const validation = validateLogin({ identifier, password });
  const canSubmit = !hasErrors(validation) && !submitting;

  /**
   * The submit button stays disabled while the form is invalid, so errors can
   * never surface from a failed submit. They appear per field instead — once
   * that field has been blurred, or after any failed submit attempt.
   */
  function fieldError(field: 'identifier' | 'password'): string | undefined {
    if (showErrors || touched[field]) return validation[field];
    return undefined;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    const result = validateLogin({ identifier, password });
    if (hasErrors(result)) {
      setTouched({ identifier: true, password: true });
      setShowErrors(true);
      return;
    }
    setShowErrors(false);

    if (!onSubmit) return;

    setSubmitting(true);
    try {
      await onSubmit({ identifier, password, rememberMe });
    } catch (error) {
      setFormError(sanitizeLoginError(error));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthCard
      title="Sign In to IIHub"
      subtitle={SUBTITLE}
      alert={
        googleNotice ? (
          <GoogleNoticeBanner kind={googleNotice} />
        ) : sessionExpired ? (
          <SessionExpiredBanner />
        ) : pendingApproval ? (
          <PendingApprovalBanner />
        ) : verified ? (
          <VerifiedBanner />
        ) : null
      }
      footerPrompt="New to IIHub?"
      footerLinkLabel="Create an account"
      footerLinkHref={signupHref}
      visual={<AuthVisual animation="security" />}
      visualTitle={VISUAL_TITLE}
      visualSubtitle={VISUAL_SUBTITLE}
    >
      <form
        noValidate
        aria-busy={submitting}
        className="space-y-5"
        onSubmit={handleSubmit}
      >
        <div className="space-y-3">
          <Field
            id="login-identifier"
            label="Email or Username"
            type="text"
            autoComplete="username"
            placeholder="you@institute.ac.in or your username"
            value={identifier}
            error={fieldError('identifier')}
            required
            onChange={(value) => {
              setIdentifier(value);
              setFormError(null);
            }}
            onBlur={() =>
              setTouched((prev) => ({ ...prev, identifier: true }))
            }
          />
          <Field
            id="login-password"
            label="Password"
            type="password"
            autoComplete="current-password"
            placeholder="Enter your password"
            value={password}
            error={fieldError('password')}
            required
            onChange={(value) => {
              setPassword(value);
              setFormError(null);
            }}
            onBlur={() => setTouched((prev) => ({ ...prev, password: true }))}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <label
            htmlFor="login-remember"
            className="flex cursor-pointer items-center gap-2 text-sm font-medium text-slate-600"
          >
            <input
              id="login-remember"
              name="remember"
              type="checkbox"
              checked={rememberMe}
              onChange={(event) => setRememberMe(event.target.checked)}
              className="h-4 w-4 cursor-pointer rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 focus:ring-offset-1"
            />
            Remember Me
          </label>
          <Link
            href={forgotPasswordHref}
            className="text-sm font-medium text-indigo-600 hover:text-indigo-700 hover:underline"
          >
            Forgot Password?
          </Link>
        </div>

        {formError ? (
          <p
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm font-medium text-rose-700"
          >
            {formError}
          </p>
        ) : null}

        <button
          type="submit"
          disabled={!canSubmit}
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
              Signing in...
            </>
          ) : (
            'Sign In'
          )}
        </button>

        {/* Divider + Google. Below the primary action so the email/username
            path stays the default, and the social path is still one click
            away. */}
        <div className="space-y-4">
          <div className="flex items-center gap-3" aria-hidden="true">
            <span className="h-px flex-1 bg-slate-200" />
            <span className="text-xs font-medium uppercase tracking-wide text-slate-400">
              or
            </span>
            <span className="h-px flex-1 bg-slate-200" />
          </div>

          <GoogleSignupButton />
        </div>
      </form>
    </AuthCard>
  );
}

/** Matches the prototype's `showNotification(text, 'warning')` toast. */
function SessionExpiredBanner() {
  return (
    <p
      role="alert"
      className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm font-medium text-amber-800"
    >
      <svg
        aria-hidden="true"
        className="mt-px h-4 w-4 shrink-0"
        viewBox="0 0 20 20"
        fill="currentColor"
      >
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d="M8.485 2.495c.673-1.167 2.357-1.167 3.03 0l6.28 10.875c.673 1.167-.17 2.625-1.516 2.625H3.72c-1.347 0-2.189-1.458-1.515-2.625L8.485 2.495zM10 5a.75.75 0 0 1 .75.75v3.5a.75.75 0 0 1-1.5 0v-3.5A.75.75 0 0 1 10 5zm0 9a1 1 0 1 0 0-2 1 1 0 0 0 0 2z"
        />
      </svg>
      <span>Session Expired - Please Login Again</span>
    </p>
  );
}

/**
 * Shown after OTP verification for an account the backend refuses to sign in
 * yet — `*_admin` accounts, whose `account_state` is `pending_approval`.
 *
 * `role="status"` rather than `alert`: it reports a steady state, not
 * something that went wrong, and it is shown on arrival rather than in
 * reaction to the user's action. The amber (not emerald) treatment is
 * deliberate — the email check passed, but sign-in is still blocked, and a
 * green tick here would promise something the next submit will not deliver.
 */
function PendingApprovalBanner() {
  return (
    <p
      role="status"
      className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm font-medium text-amber-800"
    >
      <svg
        aria-hidden="true"
        className="mt-px h-4 w-4 shrink-0"
        viewBox="0 0 20 20"
        fill="currentColor"
      >
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d="M10 18a8 8 0 1 0 0-16 8 8 0 0 0 0 16zm.75-11.25a.75.75 0 0 0-1.5 0v.506A3.001 3.001 0 0 0 7.5 13h.75a.75.75 0 0 0 0-1.5H8.5A1.5 1.5 0 0 1 10 10V6.75a.75.75 0 0 0 .75-.75z"
        />
      </svg>
      <span>
        Your email is verified and your account is waiting for approval by an
        administrator. You can sign in as soon as it is approved.
      </span>
    </p>
  );
}

/** Success banner after OTP verification: the account can now sign in. */
function VerifiedBanner() {
  return (
    <p
      role="status"
      className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm font-medium text-emerald-800"
    >
      <svg
        aria-hidden="true"
        className="mt-px h-4 w-4 shrink-0"
        viewBox="0 0 20 20"
        fill="currentColor"
      >
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d="M10 18a8 8 0 1 0 0-16 8 8 0 0 0 0 16zm3.78-9.72a.75.75 0 0 0-1.06-1.06L9 10.94 7.28 9.22a.75.75 0 0 0-1.06 1.06l2.25 2.25a.75.75 0 0 0 1.06 0l4.25-4.25z"
        />
      </svg>
      <span>Account verified - please sign in to continue.</span>
    </p>
  );
}

/**
 * Shown when the Google round-trip was cancelled or failed.
 *
 * `role="status"` rather than `alert` — the flow ended where the user put
 * it, so there is nothing to interrupt them about. The wording is
 * deliberately explicit that no account was created and nothing was signed
 * in, because a silent return to a login form reads like a glitch.
 */
function GoogleNoticeBanner({ kind }: { kind: 'cancelled' | 'failed' }) {
  return (
    <p
      role="status"
      className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm font-medium text-amber-800"
    >
      <svg
        aria-hidden="true"
        className="mt-px h-4 w-4 shrink-0"
        viewBox="0 0 20 20"
        fill="currentColor"
      >
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d="M8.485 2.495c.673-1.167 2.357-1.167 3.03 0l6.28 10.875c.673 1.167-.17 2.625-1.516 2.625H3.72c-1.347 0-2.189-1.458-1.515-2.625L8.485 2.495zM10 5a.75.75 0 0 1 .75.75v3.5a.75.75 0 0 1-1.5 0v-3.5A.75.75 0 0 1 10 5zm0 9a1 1 0 1 0 0-2 1 1 0 0 0 0 2z"
        />
      </svg>
      <span>
        {kind === 'cancelled'
          ? 'Google sign-in was cancelled. Nothing was signed in and no account was created.'
          : 'We could not complete Google sign-in. Nothing was signed in - please try again.'}
      </span>
    </p>
  );
}
