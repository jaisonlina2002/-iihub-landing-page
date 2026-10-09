'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { Field, Spinner, StrengthMeter } from './AuthField';
import {
  FULL_NAME_MAX_LENGTH,
  MOBILE_LENGTH,
  hasErrors,
  sanitizeErrorMessage,
  validateSignup,
  type SignupField,
  type SignupValues,
} from '@/lib/validation/signup';

export interface IndividualSignupFormProps {
  /**
   * Called with the raw form values once they pass client validation.
   * Wire it to `POST /api/auth/register`. The button shows its loading state
   * while the returned promise is pending, and a banner shows
   * `sanitizeErrorMessage` if it rejects.
   */
  onSubmit?: (values: SignupValues) => void | Promise<void>;
  /** Where the `Terms & Conditions` link goes. */
  termsHref?: string;
}

/**
 * The Task 3 individual registration form.
 *
 * Identical to what `/signup` shipped with — only its shell moved: the card,
 * tabs and footer now belong to the sign-up page, so this component owns just
 * the `<form>` and everything inside it.
 */
export default function IndividualSignupForm({
  onSubmit,
  termsHref = '/terms',
}: IndividualSignupFormProps) {
  const [values, setValues] = useState<SignupValues>({
    fullName: '',
    email: '',
    mobile: '',
    password: '',
    confirmPassword: '',
    terms: false,
  });
  const [touched, setTouched] = useState<Partial<Record<SignupField, boolean>>>(
    {}
  );
  const [showErrors, setShowErrors] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const validation = validateSignup(values);
  const canSubmit = !hasErrors(validation) && !submitting;

  /**
   * The submit button stays disabled while the form is invalid, so errors
   * can never surface from a failed submit. They appear per field instead —
   * once that field has been blurred, or after any failed submit attempt.
   */
  function fieldError(field: SignupField): string | undefined {
    if (showErrors || touched[field]) return validation[field];
    return undefined;
  }

  function set<Field extends SignupField>(
    field: Field,
    value: SignupValues[Field]
  ) {
    setValues((previous) => ({ ...previous, [field]: value }));
    setFormError(null);
  }

  function touch(field: SignupField) {
    setTouched((previous) => ({ ...previous, [field]: true }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    const result = validateSignup(values);
    if (hasErrors(result)) {
      setTouched({
        fullName: true,
        email: true,
        mobile: true,
        password: true,
        confirmPassword: true,
        terms: true,
      });
      setShowErrors(true);
      return;
    }
    setShowErrors(false);

    if (!onSubmit) return;

    setSubmitting(true);
    try {
      await onSubmit(values);
    } catch (error) {
      setFormError(sanitizeErrorMessage(error));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form
      noValidate
      aria-busy={submitting}
      className="space-y-5"
      onSubmit={handleSubmit}
    >
      <Field
        id="signup-full-name"
        label="Full Name"
        type="text"
        autoComplete="name"
        placeholder="Enter your full name"
        value={values.fullName}
        error={fieldError('fullName')}
        required
        maxLength={FULL_NAME_MAX_LENGTH}
        onChange={(value) => set('fullName', value)}
        onBlur={() => touch('fullName')}
      />

      <Field
        id="signup-email"
        label="Email Address"
        type="email"
        autoComplete="email"
        placeholder="you@institute.ac.in"
        value={values.email}
        error={fieldError('email')}
        required
        onChange={(value) => set('email', value)}
        onBlur={() => touch('email')}
      />

      <Field
        id="signup-mobile"
        label="Mobile Number"
        type="tel"
        autoComplete="tel"
        inputMode="numeric"
        placeholder="Enter 10-digit mobile number"
        helper="10 digits starting 6, 7, 8 or 9. We send your OTP here."
        value={values.mobile}
        error={fieldError('mobile')}
        required
        maxLength={MOBILE_LENGTH}
        onChange={(value) =>
          set('mobile', value.replace(/\D/g, '').slice(0, MOBILE_LENGTH))
        }
        onBlur={() => touch('mobile')}
      />

      <div className="space-y-1.5">
        <Field
          id="signup-password"
          label="Password"
          type="password"
          autoComplete="new-password"
          placeholder="Create a password"
          value={values.password}
          error={fieldError('password')}
          required
          reveal={{
            shown: showPassword,
            onToggle: () => setShowPassword((v) => !v),
          }}
          onChange={(value) => set('password', value)}
          onBlur={() => touch('password')}
        />
        {values.password ? <StrengthMeter password={values.password} /> : null}
      </div>

      <Field
        id="signup-confirm-password"
        label="Confirm Password"
        type="password"
        autoComplete="new-password"
        placeholder="Re-enter your password"
        value={values.confirmPassword}
        error={fieldError('confirmPassword')}
        required
        reveal={{
          shown: showConfirmPassword,
          onToggle: () => setShowConfirmPassword((v) => !v),
        }}
        onChange={(value) => set('confirmPassword', value)}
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

      <div className="space-y-1.5">
        <label
          htmlFor="signup-terms"
          className="flex cursor-pointer items-start gap-2 text-sm text-slate-600"
        >
          <input
            id="signup-terms"
            name="terms"
            type="checkbox"
            checked={values.terms}
            required
            aria-required="true"
            aria-invalid={fieldError('terms') ? true : undefined}
            aria-describedby={
              fieldError('terms') ? 'signup-terms-error' : undefined
            }
            onChange={(event) => set('terms', event.target.checked)}
            onBlur={() => touch('terms')}
            className="mt-0.5 h-4 w-4 cursor-pointer rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 focus:ring-offset-1"
          />
          <span>
            I agree to the{' '}
            <Link
              href={termsHref}
              className="font-semibold text-indigo-600 hover:text-indigo-700 hover:underline"
            >
              Terms &amp; Conditions
            </Link>
          </span>
        </label>

        {fieldError('terms') ? (
          <p
            id="signup-terms-error"
            className="text-xs font-medium text-rose-600"
          >
            {fieldError('terms')}
          </p>
        ) : null}
      </div>

      <button
        type="submit"
        disabled={!canSubmit}
        className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white shadow-sm shadow-indigo-500/30 transition-all hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-indigo-400 disabled:shadow-none"
      >
        {submitting ? (
          <>
            <Spinner />
            Creating account...
          </>
        ) : (
          'Sign Up Free'
        )}
      </button>
    </form>
  );
}
