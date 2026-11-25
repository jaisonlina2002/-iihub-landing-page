'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import AuthAnimation from './AuthAnimation';
import AuthSplitShell, { Accent } from './AuthSplitShell';
import { Field, StrengthMeter } from './AuthField';
import BackButton from '@/shared/ui/BackButton';
import {
  sanitizeResetError,
  validateNewPassword,
  type NewPasswordErrors,
  type NewPasswordField,
} from '@shared/validation/auth';
import { resetPassword } from '@/features/identity/api/auth';

/** Matches the sign-up strength meter, so both screens look the same. */
const PASSWORD_RULES = [
  'At least 8 characters',
  'One uppercase and one lowercase letter',
  'One digit and one special character',
];

/** The split-screen panel shared by every state of this page. */
const HERO = {
  heroTitle: (
    <>
      A fresh start, <Accent>safely</Accent>
    </>
  ),
  heroSubtitle:
    'Choose a strong new password to keep your work and verified credentials secure.',
  visual: <AuthAnimation animation="reset" fill />,
};

export interface ResetPasswordFormProps {
  /** The account the recovery code was issued for. */
  identifier: string;
  /** The code typed on `/forgot-password`, still unspent. */
  otp: string;
  loginHref?: string;
  forgotHref?: string;
}

/**
 * Password reset (M2-4-09).
 *
 * The code is no longer typed here: it is collected on `/forgot-password`,
 * which hands it over in the query string once the person has entered it.
 * This screen therefore holds only the two password fields.
 *
 * The password rules are NOT re-implemented here - `validateNewPassword`
 * delegates to the same `validatePassword` the sign-up screen uses, so a
 * password that would have been accepted at registration is always accepted
 * here, and the two can never drift.
 *
 * The backend still verifies the code in the same transaction that changes
 * the password, so a wrong or expired code surfaces here (via
 * `sanitizeResetError`) and the code remains single-use. Distinguishing the
 * failures is safe on this screen (unlike sign-in) because the person has
 * already proved ownership of the recovery destination.
 */
export default function ResetPasswordForm({
  identifier,
  otp,
  loginHref = '/login',
  forgotHref = '/forgot-password',
}: ResetPasswordFormProps) {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [touched, setTouched] = useState<Partial<Record<NewPasswordField, boolean>>>({});
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const validation = validateNewPassword({ password, confirmPassword });

  function fieldError(field: NewPasswordField): string | undefined {
    return touched[field] ? validation[field] : undefined;
  }

  /**
   * Interacting marks the field touched; un-touched fields never show an
   * error before the person has typed.
   */
  function touch(field: NewPasswordField) {
    setTouched((previous) => ({ ...previous, [field]: true }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    if (hasError(validation)) {
      setTouched({ password: true, confirmPassword: true });
      setFormError('Please check the highlighted fields.');
      return;
    }

    setSubmitting(true);
    try {
      await resetPassword({ identifier, otp, password });
      setDone(true);
    } catch (error) {
      setFormError(sanitizeResetError(error));
    } finally {
      setSubmitting(false);
    }
  }

  /* ------------------------------ success ----------------------------- */

  if (done) {
    return (
      <AuthSplitShell {...HERO} title="Password updated" subtitle="You are all set.">
        <div className="space-y-5">
          <p
            role="status"
            className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm font-medium text-emerald-800"
          >
            Your password has been changed. You can now sign in with your new
            password.
          </p>

          <Link
            href={loginHref}
            className="flex w-full items-center justify-center rounded-xl bg-brand-navy px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-brand-navy/25 transition-all hover:-translate-y-px hover:bg-brand-ink focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-orange/40 active:translate-y-0 active:scale-[0.99] disabled:translate-y-0 disabled:cursor-not-allowed disabled:bg-brand-navy/50 disabled:shadow-none"
          >
            Continue to sign in
          </Link>
        </div>
      </AuthSplitShell>
    );
  }

  /* -------------------------------- form ------------------------------ */

  return (
    <AuthSplitShell
      {...HERO}
      title="Reset your password"
      subtitle="Choose a new password for your account."
      footerPrompt="Need a new code?"
      footerLinkLabel="Request another"
      footerLinkHref={forgotHref}
    >
      <div className="mb-2">
        <BackButton fallback={forgotHref || "/login"} />
      </div>
      <form
        noValidate
        aria-busy={submitting}
        className="space-y-5"
        onSubmit={handleSubmit}
      >
        <p className="text-xs text-slate-500">
          Sent to{' '}
          <span className="font-semibold text-slate-700">{identifier}</span>
        </p>

        <div className="space-y-1.5">
          <Field
            id="reset-password"
            label="New Password"
            type={showPassword ? 'text' : 'password'}
            autoComplete="new-password"
            placeholder="Enter a new password"
            value={password}
            error={fieldError('password')}
            required
            reveal={{
              shown: showPassword,
              onToggle: () => setShowPassword((value) => !value),
            }}
            onChange={(value) => {
              setPassword(value);
              setFormError(null);
              touch('password');
            }}
          />

          {password ? <StrengthMeter password={password} /> : null}

          <ul className="space-y-1 pt-1">
            {PASSWORD_RULES.map((rule) => (
              <li key={rule} className="text-xs text-slate-500">
                {rule}
              </li>
            ))}
          </ul>
        </div>

        <Field
          id="reset-confirm-password"
          label="Confirm New Password"
          type={showPassword ? 'text' : 'password'}
          autoComplete="new-password"
          placeholder="Re-enter your new password"
          value={confirmPassword}
          error={fieldError('confirmPassword')}
          required
          onChange={(value) => {
            setConfirmPassword(value);
            setFormError(null);
            touch('confirmPassword');
          }}
        />

        {formError ? (
          <div
            role="alert"
            className="space-y-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3"
          >
            <p className="text-sm font-medium text-rose-700">{formError}</p>

            {/* A rejected code can only be fixed by asking for a fresh one,
                so the way out is offered right where the message appears. */}
            <Link
              href={forgotHref}
              className="inline-block text-sm font-semibold text-orange-700 hover:text-orange-800 hover:underline"
            >
              Request another code
            </Link>
          </div>
        ) : null}

        <button
          type="submit"
          disabled={submitting}
          className="flex w-full items-center justify-center rounded-xl bg-brand-navy px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-brand-navy/25 transition-all hover:-translate-y-px hover:bg-brand-ink focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-orange/40 active:translate-y-0 active:scale-[0.99] disabled:translate-y-0 disabled:cursor-not-allowed disabled:bg-brand-navy/50 disabled:shadow-none"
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
              Updating...
            </>
          ) : (
            'Reset password'
          )}
        </button>
      </form>
    </AuthSplitShell>
  );
}

/** True when at least one field holds an error. */
function hasError(errors: NewPasswordErrors): boolean {
  return Object.keys(errors).length > 0;
}

/**
 * Reads `?identifier=` and `?code=`, both written by `/forgot-password`
 * after the code was entered. Without them there is nothing to reset, so the
 * screen points back at `/forgot-password` instead of showing a form that
 * cannot succeed.
 */
export function ResetPasswordScreen() {
  const params = useSearchParams();
  const identifier = params.get('identifier')?.trim() ?? '';
  const otp = params.get('code')?.trim() ?? '';
  // Set by the organisation sign-in, so recovery returns to its own door.
  const org = params.get('portal') === 'org';

  if (!identifier || !otp) {
    return (
      <AuthSplitShell
        {...HERO}
        title="Reset your password"
        subtitle="We could not tell which account this reset is for."
        footerPrompt="Start again"
        footerLinkLabel="Request a code"
        footerLinkHref={org ? '/forgot-password?portal=org' : '/forgot-password'}
      >
        <p className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-600">
          Enter your verification code on the previous page, or request a new
          one.
        </p>
      </AuthSplitShell>
    );
  }

  return (
    <ResetPasswordForm
      identifier={identifier}
      otp={otp}
      loginHref={org ? '/org/login' : '/login'}
      forgotHref={org ? '/forgot-password?portal=org' : '/forgot-password'}
    />
  );
}
