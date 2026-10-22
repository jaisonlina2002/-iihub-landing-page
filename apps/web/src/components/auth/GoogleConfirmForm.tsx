'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import AuthCard from './AuthCard';
import { confirmGoogleAccount } from '@/lib/api/auth';
import {
  MOBILE_LENGTH,
  sanitizeErrorMessage,
  validateMobile,
} from '@/lib/validation/signup';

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
  'Confirm your details to finish creating your I2Hub account.';

/**
 * First-time Google OAuth confirmation (M2-4-09).
 *
 * The name and email are NOT editable: they were proven by Google, and
 * letting them be changed here would decouple the I2Hub account from the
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
      router.push('/profile-setup');
    } catch (error) {
      setFormError(sanitizeErrorMessage(error));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthCard
      title="Confirm your details"
      subtitle={SUBTITLE}
      width="md"
      footerPrompt="Not you?"
      footerLinkLabel="Use a different account"
      footerLinkHref="/login"
    >
      <form
        noValidate
        aria-busy={submitting}
        className="space-y-5"
        onSubmit={handleSubmit}
      >
        {/* ---------------- read-only, straight from Google -------------- */}
        <div className="space-y-3">
          <ReadOnlyField id="google-name" label="Full Name" value={name} />
          <ReadOnlyField id="google-email" label="Email Address" value={email} />
        </div>

        <p className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs leading-relaxed text-slate-600">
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
              placeholder="Enter your mobile number"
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
              }}
              onBlur={() => setMobileTouched(true)}
              className="w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-4 focus:ring-indigo-500/10 sm:text-sm"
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
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            <span>
              I agree to the{' '}
              <Link
                href={termsHref}
                className="font-semibold text-indigo-600 hover:underline"
              >
                Terms &amp; Conditions
              </Link>{' '}
              and the{' '}
              <Link
                href={privacyHref}
                className="font-semibold text-indigo-600 hover:underline"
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
              Creating account...
            </>
          ) : (
            'Create account'
          )}
        </button>
      </form>
    </AuthCard>
  );
}

/**
 * A value the user may read and copy but not edit.
 *
 * `readOnly` rather than `disabled`: a disabled input is dropped from the
 * tab order and many screen readers skip it, which would hide the single
 * most important fact on this screen - which Google account is being used.
 */
function ReadOnlyField({
  id,
  label,
  value,
}: {
  id: string;
  label: string;
  value: string;
}) {
  return (
    <div className="space-y-1.5">
      <label
        htmlFor={id}
        className="text-xs font-semibold uppercase tracking-wide text-slate-500"
      >
        {label}
      </label>
      <input
        id={id}
        name={id}
        type="text"
        value={value}
        readOnly
        aria-readonly="true"
        className="w-full cursor-default rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-base text-slate-700 outline-none sm:text-sm"
      />
    </div>
  );
}
