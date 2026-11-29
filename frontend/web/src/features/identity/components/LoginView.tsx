'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import AccountTypeSwitch from './AccountTypeSwitch';
import GoogleSignupButton from './GoogleSignupButton';
import LoginHero from './LoginHero';
import { Field, Spinner } from './AuthField';
import {
  hasErrors,
  sanitizeLoginError,
  validateLogin,
} from '@shared/validation/auth';
import BrandName from './BrandName';

export interface LoginValues {
  /**
   * Whatever was typed into the single "Email or Username" box. It travels
   * to the API as `identifier` - the server accepts an email or a username
   * there, and refuses a username sent in its legacy `email` field.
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
  /** With sessionExpired: the session was ended from another device, so the banner says so. */
  signedOutElsewhere?: boolean;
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

const SUBTITLE = 'Welcome back! Enter your details to pick up where you left off.';

const HERO_SUBTITLE =
  'Showcase your projects, get them verified, and connect with innovators across India.';

export default function LoginView({
  onSubmit,
  forgotPasswordHref = '/forgot-password',
  signupHref = '/signup?type=individual',
  sessionExpired = false,
  signedOutElsewhere = false,
  verified = false,
  pendingApproval = false,
  googleNotice = null,
}: LoginViewProps) {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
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

  const notice = googleNotice ? (
    <GoogleNoticeBanner kind={googleNotice} />
  ) : sessionExpired ? (
    <SessionExpiredBanner signedOutElsewhere={signedOutElsewhere} />
  ) : pendingApproval ? (
    <PendingApprovalBanner />
  ) : verified ? (
    <VerifiedBanner />
  ) : null;

  return (
    <main className="min-h-screen w-full bg-white lg:grid lg:grid-cols-[minmax(0,1.08fr)_minmax(0,1fr)]">
      {/* ----------------------------------------------- BRAND PANEL (desktop) */}
      <aside className="relative hidden overflow-hidden bg-[linear-gradient(135deg,#eaf2ff_0%,#dbe8ff_45%,#c9dcfb_100%)] px-12 py-10 text-slate-900 lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col xl:px-16">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full bg-[radial-gradient(closest-side,rgba(255,153,51,0.22),transparent)]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-28 -left-24 h-[28rem] w-[28rem] rounded-full bg-[radial-gradient(closest-side,rgba(11,82,189,0.22),transparent)]"
        />

        <Link
          href="/"
          aria-label="I2HUB home"
          className="relative flex w-fit items-center gap-3 rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange"
        >
          <LogoMark />
          <span className="font-heading text-lg font-bold tracking-tight">
            <BrandName />
          </span>
        </Link>

        <div className="relative mt-10 max-w-lg">
          <h2 className="font-heading text-4xl font-extrabold leading-[1.1] tracking-tight xl:text-5xl">
            Turn your ideas into{' '}
            <span className="text-brand-orange">verified impact</span>
          </h2>
          <p className="mt-4 text-base leading-relaxed text-slate-600">
            {HERO_SUBTITLE}
          </p>
        </div>

        {/* The scene takes all the height left under the headline, and is drawn
            a little larger than its box (the artwork has clear margins), so it
            is big on every screen and never forces a scroll. */}
        <div className="relative -mb-4 flex min-h-0 flex-1 items-center justify-center">
          <div className="aspect-square h-full max-h-[760px] scale-[1.4] [@media(max-height:780px)]:scale-[1.15]">
            <LoginHero />
          </div>
        </div>
      </aside>

      {/* ----------------------------------------------------------- FORM SIDE */}
      <section className="flex min-h-screen items-center justify-center bg-gradient-to-br from-white via-white to-brand-mist px-5 py-10 sm:px-10">
        <div className="w-full max-w-md">
          {/* Phones and tablets have no brand panel, so the brand leads here. */}
          <Link
            href="/"
            aria-label="I2HUB home"
            className="mb-8 flex w-fit items-center gap-3 rounded-xl lg:hidden focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange"
          >
            <LogoMark />
            <span className="font-heading text-lg font-bold tracking-tight">
              <BrandName />
            </span>
          </Link>

          <div className="space-y-3">
            <h1 className="font-heading text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
              Sign in to I2HUB
            </h1>
            <p className="text-sm leading-relaxed text-slate-600 sm:text-base">
              {SUBTITLE}
            </p>
            <AccountTypeSwitch current="individual" mode="signin" />
          </div>

          {notice ? <div className="mt-6">{notice}</div> : null}

          <form
            noValidate
            aria-busy={submitting}
            className="mt-8 space-y-5"
            onSubmit={handleSubmit}
          >
            <div className="space-y-4">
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
                  setTouched((prev) => ({ ...prev, identifier: true }));
                }}
              />
              <Field
                id="login-password"
                label="Password"
                type="password"
                autoComplete="current-password"
                placeholder="Enter your password"
                value={password}
                reveal={{ shown: showPassword, onToggle: () => setShowPassword((v) => !v) }}
                error={fieldError('password')}
                required
                onChange={(value) => {
                  setPassword(value);
                  setFormError(null);
                  setTouched((prev) => ({ ...prev, password: true }));
                }}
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
                  className="h-4 w-4 cursor-pointer rounded border-slate-300 text-brand-orange focus:ring-brand-orange focus:ring-offset-1"
                />
                Remember me
              </label>
              <Link
                href={forgotPasswordHref}
                className="rounded text-sm font-semibold text-orange-700 underline-offset-4 transition-colors hover:text-orange-800 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange focus-visible:ring-offset-2"
              >
                Forgot Password?
              </Link>
            </div>

            {formError ? (
              <p
                role="alert"
                className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700"
              >
                {formError}
              </p>
            ) : null}

            <button
              type="submit"
              disabled={!canSubmit}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand-navy px-4 py-3.5 text-sm font-semibold text-white shadow-lg shadow-brand-navy/25 transition-all duration-150 hover:-translate-y-px hover:bg-brand-ink hover:shadow-xl hover:shadow-brand-navy/30 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-orange/40 active:translate-y-0 active:scale-[0.99] disabled:translate-y-0 disabled:cursor-not-allowed disabled:bg-brand-navy/50 disabled:shadow-none"
            >
              {submitting ? (
                <>
                  <Spinner />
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
                <span className="text-xs font-semibold uppercase tracking-wider text-muted">
                  or
                </span>
                <span className="h-px flex-1 bg-slate-200" />
              </div>

              <GoogleSignupButton rememberMe={rememberMe} />
            </div>
          </form>

          <p className="mt-8 border-t border-slate-100 pt-6 text-center text-sm text-slate-500">
            New to I2HUB?{' '}
            <Link
              href={signupHref}
              className="rounded font-semibold text-orange-700 underline-offset-4 transition-colors hover:text-orange-800 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange focus-visible:ring-offset-2"
            >
              Create an account
            </Link>
          </p>
        </div>
      </section>
    </main>
  );
}

/** The I2HUB badge used in the page header: the whole logo, in its own colours, on a white chip. */
export function LogoMark() {
  return (
    <span className="flex items-center justify-center rounded-xl bg-white px-3 py-1.5 shadow-md shadow-brand-navy/15 ring-1 ring-slate-200">
      <Image src="/iihub-wordmark-dark.png" alt="I2HUB" width={145} height={40} priority className="h-9 w-auto" />
    </span>
  );
}

/** Matches the prototype's `showNotification(text, 'warning')` toast. */
function SessionExpiredBanner({ signedOutElsewhere = false }: { signedOutElsewhere?: boolean }) {
  return (
    <p
      role="alert"
      className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-800"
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
        {signedOutElsewhere
          ? 'You were signed out from another device. Sign in again to continue.'
          : 'Session Expired - Please Login Again'}
      </span>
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
      className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800"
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
      className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-800"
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
          : 'We could not complete Google sign-in, so you are not signed in. Please try again.'}
      </span>
    </p>
  );
}