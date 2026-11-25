'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import AuthHeading, { ICONS } from './AuthHeading';
import { useAcceptedTerms } from '../useAcceptedTerms';
import SignupShell from './SignupShell';
import { confirmGoogleAccount } from '@/features/identity/api/auth';
import {
  MOBILE_LENGTH,
  sanitizeErrorMessage,
  validateMobile,
} from '@shared/validation/signup';

export interface GoogleConfirmFormProps {
  /** Established by Google and shown read-only. */
  name: string;
  /** Established by Google and shown read-only. */
  email: string;
  /** Terms link target. */
  termsHref?: string;
  /** Privacy link target. */
  privacyHref?: string;
}

const SUBTITLE =
  'Confirm your details to finish creating your I2HUB account.';

/**
 * First-time Google OAuth confirmation (M2-4-09).
 *
 * The name and email are NOT editable: they were proven by Google, and
 * letting them be changed here would decouple the I2HUB account from the
 * identity it was created with. Only the two things Google cannot know -
 * an Indian mobile number and consent to our terms - are collected.
 *
 * SUBMIT: `POST /api/auth/google/confirm` (M2-4-07's endpoint), which
 * creates the account and clears the pending OAuth session. On success the
 * user goes straight to `/profile-setup`, per the task.
 *
 * ABORT: "Use a different account" returns to `/login`. The pending session
 * is invalidated server-side when it expires, so abandoning this screen
 * cannot leave a half-created account behind.
 */
export default function GoogleConfirmForm({
  name,
  email,
  termsHref = '/terms',
  privacyHref = '/privacy',
}: GoogleConfirmFormProps) {
  const router = useRouter();

  const [mobile, setMobile] = useState('');
  const [accepted, setAccepted] = useState(false);
  const [mobileTouched, setMobileTouched] = useState(false);
  const [termsTouched, setTermsTouched] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useAcceptedTerms(() => setAccepted(true));

  // Mobile is optional, so an empty box is valid. `validateMobile` is only
  // consulted once the user has actually typed something.
  const mobileError =
    mobileTouched && mobile ? validateMobile(mobile) : undefined;
  const termsError =
    termsTouched && !accepted ? 'Please accept the Terms & Conditions.' : undefined;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    if (mobile && validateMobile(mobile)) {
      setMobileTouched(true);
      return;
    }
    if (!accepted) {
      setTermsTouched(true);
      return;
    }

    setSubmitting(true);
    try {
      await confirmGoogleAccount({
        mobile: mobile || undefined,
        acceptTerms: true,
      });
      router.replace('/profile-setup');
    } catch (error) {
      setFormError(sanitizeErrorMessage(error));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <SignupShell
      footerPrompt="Not you?"
      footerLinkLabel="Use a different account"
      footerLinkHref="/login"
    >
      <AuthHeading icon={ICONS.user} title="Confirm your details" subtitle={SUBTITLE} />
      <form
        noValidate
        aria-busy={submitting}
        className="space-y-4"
        onSubmit={handleSubmit}
      >
        {/* ---------------- read-only, straight from Google -------------- */}
        <div
          role="group"
          aria-label="Your Google account"
          className="flex items-center gap-3 rounded-2xl bg-brand-mist p-3.5"
        >
          <span
            aria-hidden="true"
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-brand-navy to-[#0b52bd] text-lg font-bold text-white shadow-md shadow-brand-navy/30"
          >
            {(name.trim()[0] ?? '?').toUpperCase()}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-bold text-slate-900">{name}</p>
            <p className="truncate text-sm text-slate-600">{email}</p>
          </div>
          <span className="flex shrink-0 items-center gap-1 rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-slate-600 ring-1 ring-slate-200">
            <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" aria-hidden="true">
              <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.27-4.74 3.27-8.1z" />
              <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23z" />
              <path fill="#FBBC05" d="M5.84 14.1A6.6 6.6 0 0 1 5.5 12c0-.73.13-1.44.34-2.1V7.06H2.18a11 11 0 0 0 0 9.88l3.66-2.84z" />
              <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1A11 11 0 0 0 2.18 7.06l3.66 2.84C6.71 7.31 9.14 5.38 12 5.38z" />
            </svg>
            Google
          </span>
        </div>

        <p className="-mt-1 text-center text-xs text-slate-500">
          These details come from your Google account and cannot be changed
          here.
        </p>

        {/* ---------------- optional Indian mobile ----------------------- */}
        <div>
          <label
            htmlFor="google-mobile"
            className="mb-1.5 block text-sm font-medium text-slate-700"
          >
            Mobile Number{' '}
            <span className="text-xs font-normal text-slate-500">
              (optional)
            </span>
          </label>

          <div className="flex items-stretch gap-2">
            <span
              aria-hidden="true"
              className="flex select-none items-center rounded-xl border border-slate-300 bg-slate-50 px-3 text-sm font-semibold text-slate-600"
            >
              +91
            </span>

            <input
              id="google-mobile"
              name="mobile"
              type="tel"
              autoComplete="tel-national"
              inputMode="numeric"
              placeholder="98765 43210"
              value={mobile}
              maxLength={MOBILE_LENGTH}
              aria-invalid={mobileError ? true : undefined}
              aria-describedby={
                mobileError ? 'google-mobile-error' : 'google-mobile-help'
              }
              onChange={(event) => {
                setMobile(
                  event.target.value.replace(/\D/g, '').slice(0, MOBILE_LENGTH)
                );
                setFormError(null);
                setMobileTouched(true);
              }}
              className="w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base text-slate-900 placeholder:text-slate-400 focus:border-brand-navy focus:outline-none focus:ring-4 focus:ring-brand-navy/10 sm:text-sm"
            />
          </div>

          <p id="google-mobile-help" className="mt-1.5 text-xs text-slate-500">
            Used for account recovery and two-factor alerts.
          </p>

          {mobileError ? (
            <p
              id="google-mobile-error"
              className="mt-1.5 text-xs font-medium text-rose-600"
            >
              {mobileError}
            </p>
          ) : null}
        </div>

        {/* ---------------- consent --------------------------------------- */}
        <div className="space-y-1.5">
          <label
            htmlFor="google-terms"
            className="flex cursor-pointer items-start gap-2 text-sm text-slate-600"
          >
            <input
              id="google-terms"
              name="terms"
              type="checkbox"
              checked={accepted}
              aria-required="true"
              aria-invalid={termsError ? true : undefined}
              aria-describedby={
                termsError ? 'google-terms-error' : undefined
              }
              onChange={(event) => {
                setAccepted(event.target.checked);
                setTermsTouched(true);
                setFormError(null);
              }}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-orange-700 focus:ring-brand-orange"
            />
            <span>
              I agree to the{' '}
              <Link
                href={termsHref}
                target="_blank"
                rel="opener"
                title="Opens in a new tab"
                className="font-semibold text-orange-700 hover:underline"
              >
                Terms &amp; Conditions
              </Link>{' '}
              and the{' '}
              <Link
                href={privacyHref}
                target="_blank"
                rel="opener"
                title="Opens in a new tab"
                className="font-semibold text-orange-700 hover:underline"
              >
                Privacy Policy
              </Link>
            </span>
          </label>

          {termsError ? (
            <p
              id="google-terms-error"
              className="text-xs font-medium text-rose-600"
            >
              {termsError}
            </p>
          ) : null}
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
              Creating account...
            </>
          ) : (
            'Create account'
          )}
        </button>
      </form>
    </SignupShell>
  );
}
