'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  useRef,
  useState,
  type ClipboardEvent,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import AuthAnimation from './AuthAnimation';
import AuthHeading, { ICONS } from './AuthHeading';
import SignupShell from './SignupShell';
import { Field, StrengthMeter } from './AuthField';
import {
  OTP_LENGTH,
  sanitizeResetError,
  validateResetPassword,
  type ResetPasswordErrors,
  type ResetPasswordField,
} from '@/lib/validation/auth';
import { resetPassword } from '@/lib/api/auth';

const BOXES = Array.from({ length: OTP_LENGTH }, (_, index) => index);

/** Matches the sign-up strength meter, so both screens look the same. */
const PASSWORD_RULES = [
  '8+ characters',
  'upper and lower case',
  'a digit',
  'a special character',
];

export interface ResetPasswordFormProps {
  /** The account the recovery code was issued for. */
  identifier: string;
  loginHref?: string;
  forgotHref?: string;
}

/**
 * Password reset (M2-4-09).
 *
 * The password rules are NOT re-implemented here - `validateResetPassword`
 * delegates to the same `validatePassword` the sign-up screen uses, so a
 * password that would have been accepted at registration is always accepted
 * here, and the two can never drift.
 *
 * Failures are mapped by `sanitizeResetError`, which distinguishes expired
 * code, wrong code, throttling and a locked account. That is safe on this
 * screen (unlike sign-in) because the user has already proved ownership of
 * the recovery destination.
 */
export default function ResetPasswordForm({
  identifier,
  loginHref = '/login',
  forgotHref = '/forgot-password',
}: ResetPasswordFormProps) {
  const [digits, setDigits] = useState<string[]>(() =>
    Array.from({ length: OTP_LENGTH }, () => '')
  );
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [touched, setTouched] = useState<
    Partial<Record<ResetPasswordField, boolean>>
  >({});
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const boxesRef = useRef<Array<HTMLInputElement | null>>([]);

  const otp = digits.join('');
  const validation = validateResetPassword({ otp, password, confirmPassword });

  function fieldError(field: ResetPasswordField): string | undefined {
    return touched[field] ? validation[field] : undefined;
  }

  function touch(field: ResetPasswordField) {
    setTouched((previous) => ({ ...previous, [field]: true }));
  }

  /* ------------------------------ OTP boxes --------------------------- */

  function setDigit(index: number, raw: string) {
    const digit = raw.replace(/\D/g, '').slice(-1);
    setDigits((previous) => {
      const next = [...previous];
      next[index] = digit;
      return next;
    });
    setFormError(null);

    // Typing a digit jumps forward, which is what people expect from a
    // one-time-code field on both keyboard and phone.
    if (digit && index < OTP_LENGTH - 1) {
      boxesRef.current[index + 1]?.focus();
    }
  }

  function handleKeyDown(
    index: number,
    event: KeyboardEvent<HTMLInputElement>
  ) {
    if (event.key === 'Backspace' && !digits[index] && index > 0) {
      boxesRef.current[index - 1]?.focus();
    }
  }

  function handlePaste(event: ClipboardEvent<HTMLInputElement>) {
    const pasted = event.clipboardData
      .getData('text')
      .replace(/\D/g, '')
      .slice(0, OTP_LENGTH);

    if (!pasted) return;
    event.preventDefault();

    setDigits(
      Array.from({ length: OTP_LENGTH }, (_, index) => pasted[index] ?? '')
    );
    setFormError(null);
    boxesRef.current[Math.min(pasted.length, OTP_LENGTH - 1)]?.focus();
  }

  /* ------------------------------- submit ----------------------------- */

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    if (hasError(validation)) {
      setTouched({ otp: true, password: true, confirmPassword: true });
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
      <SignupShell>
        <AuthHeading
          icon={ICONS.check}
          visual={<AuthAnimation animation="profile" fill />}
          title="Password updated"
          subtitle="You are all set."
        />
        <div className="space-y-4">
          <p
            role="status"
            className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm font-medium text-emerald-800"
          >
            Your password has been changed. You can now sign in with your new
            password.
          </p>

          <Link
            href={loginHref}
            className="flex w-full items-center justify-center rounded-xl bg-brand-navy px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-brand-navy/25 transition-all hover:-translate-y-px hover:bg-brand-ink focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-orange/40 active:translate-y-0 active:scale-[0.99]"
          >
            Continue to sign in
          </Link>
        </div>
      </SignupShell>
    );
  }

  /* -------------------------------- form ------------------------------ */

  return (
    <SignupShell
      footerPrompt="Need a new code?"
      footerLinkLabel="Request another"
      footerLinkHref={forgotHref}
    >
      <AuthHeading
        icon={ICONS.key}
        visualSize="sm"
        visual={
          <div className="h-full w-full scale-[1.7]">
            <AuthAnimation animation="otp" fill />
          </div>
        }
        title="Reset your password"
        subtitle="Enter your 6-digit code, then choose a new password."
      />
      <form
        noValidate
        aria-busy={submitting}
        className="space-y-4"
        onSubmit={handleSubmit}
      >
        <p className="-mt-1 text-center text-xs text-slate-500">
          Sent to{' '}
          <span className="rounded-full bg-brand-mist px-2 py-0.5 font-semibold text-brand-navy">
            {identifier}
          </span>
        </p>

        <div>
          <div className="flex justify-center gap-2 sm:gap-2.5">
            {BOXES.map((index) => (
              <input
                key={index}
                ref={(node) => {
                  boxesRef.current[index] = node;
                }}
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={1}
                value={digits[index]}
                aria-label={`Verification code digit ${index + 1}`}
                aria-invalid={fieldError('otp') ? true : undefined}
                aria-describedby={
                  fieldError('otp') ? 'reset-otp-error' : undefined
                }
                onChange={(event) => setDigit(index, event.target.value)}
                onKeyDown={(event) => handleKeyDown(index, event)}
                onPaste={handlePaste}
                className="h-12 w-10 rounded-xl border-2 border-slate-200 bg-slate-50 text-center text-xl font-bold text-brand-navy outline-none transition-all focus:border-brand-navy focus:bg-white focus:ring-4 focus:ring-brand-navy/10 sm:h-14 sm:w-12"
              />
            ))}
          </div>

          {fieldError('otp') ? (
            <p
              id="reset-otp-error"
              className="mt-1.5 text-center text-xs font-medium text-rose-600"
            >
              {fieldError('otp')}
            </p>
          ) : null}
        </div>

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
            }}
            onBlur={() => touch('password')}
          />

          {password ? <StrengthMeter password={password} /> : null}

          <p className="text-xs text-slate-500">
            {PASSWORD_RULES.join(' · ')}
          </p>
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
          }}
          onBlur={() => touch('confirmPassword')}
        />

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
              Updating...
            </>
          ) : (
            'Reset password'
          )}
        </button>
      </form>
    </SignupShell>
  );
}

/** True when at least one field holds an error. */
function hasError(errors: ResetPasswordErrors): boolean {
  return Object.keys(errors).length > 0;
}

/**
 * Reads `?identifier=` so the code the user already received stays bound to
 * its account. Without it there is nothing to reset, so the screen points
 * back at `/forgot-password` instead of showing a form that cannot succeed.
 */
export function ResetPasswordScreen() {
  const params = useSearchParams();
  const identifier = params.get('identifier')?.trim() ?? '';

  if (!identifier) {
    return (
      <SignupShell
        footerPrompt="Start again"
        footerLinkLabel="Request a code"
        footerLinkHref="/forgot-password"
      >
        <AuthHeading
          icon={ICONS.key}
          title="Reset your password"
          subtitle="We could not tell which account this reset is for."
        />
        <p className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-600">
          Open the link from your recovery email, or request a new code.
        </p>
      </SignupShell>
    );
  }

  return <ResetPasswordForm identifier={identifier} />;
}
