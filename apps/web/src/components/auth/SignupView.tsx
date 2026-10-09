'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import AuthCard from './AuthCard';
import {
  FULL_NAME_MAX_LENGTH,
  MOBILE_LENGTH,
  hasErrors,
  passwordStrength,
  sanitizeErrorMessage,
  validateSignup,
  type SignupField,
  type SignupValues,
} from '@/lib/validation/signup';

export interface SignupViewProps {
  /**
   * Called with the raw form values once they pass client validation.
   * Wire it to `POST /api/auth/register`. The button shows its loading state
   * while the returned promise is pending, and a banner shows
   * `sanitizeErrorMessage` if it rejects.
   */
  onSubmit?: (values: SignupValues) => void | Promise<void>;
  /** Where `Sign in instead` goes. */
  loginHref?: string;
  /** Where the `Terms & Conditions` link goes. */
  termsHref?: string;
}

/**
 * AC-01.1 puts the full registration copy on the prototype's sign-up mode:
 * same card, same type scale and palette as the sign-in screen, but its own
 * heading, its own supporting line and its own button label.
 */
const SUBTITLE =
  'Join the verified innovation network and start showcasing your projects.';

export default function SignupView({
  onSubmit,
  loginHref = '/login',
  termsHref = '/terms',
}: SignupViewProps) {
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
    <AuthCard
      title="Create your IIHub Account"
      subtitle={SUBTITLE}
      align="center"
      width="md"
      footerPrompt="Already have an account?"
      footerLinkLabel="Sign in instead"
      footerLinkHref={loginHref}
    >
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
          {values.password ? (
            <StrengthMeter password={values.password} />
          ) : null}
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
    </AuthCard>
  );
}

interface FieldProps {
  id: string;
  label: string;
  type: string;
  value: string;
  placeholder: string;
  autoComplete: string;
  error?: string;
  helper?: string;
  required?: boolean;
  inputMode?: 'text' | 'numeric' | 'decimal' | 'email' | 'tel';
  maxLength?: number;
  /** Adds the Show / Hide affordance — password fields only. */
  reveal?: { shown: boolean; onToggle: () => void };
  onChange: (value: string) => void;
  onBlur?: () => void;
}

function Field({
  id,
  label,
  type,
  value,
  placeholder,
  autoComplete,
  error,
  helper,
  required,
  inputMode,
  maxLength,
  reveal,
  onChange,
  onBlur,
}: FieldProps) {
  const errorId = `${id}-error`;
  const helperId = `${id}-helper`;
  const describedBy = error ? errorId : helper ? helperId : undefined;

  const inputType = reveal ? (reveal.shown ? 'text' : 'password') : type;

  return (
    <div className="space-y-1.5">
      <label
        htmlFor={id}
        className="text-xs font-semibold uppercase tracking-wide text-slate-500"
      >
        {label}
      </label>

      <div className="relative">
        <input
          id={id}
          name={id}
          type={inputType}
          value={value}
          placeholder={placeholder}
          autoComplete={autoComplete}
          required={required}
          aria-required={required ? true : undefined}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          inputMode={inputMode}
          maxLength={maxLength}
          onChange={(event) => onChange(event.target.value)}
          onBlur={onBlur}
          className={[
            'w-full rounded-xl border bg-white px-3.5 py-2.5 text-base text-slate-900 sm:text-sm',
            'transition-colors placeholder:text-slate-400',
            'focus:outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10',
            reveal ? 'pr-14' : '',
            error
              ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/10'
              : 'border-slate-300 hover:border-slate-400',
          ]
            .filter(Boolean)
            .join(' ')}
        />

        {reveal ? (
          <button
            type="button"
            onClick={reveal.onToggle}
            aria-pressed={reveal.shown}
            aria-label={`${reveal.shown ? 'Hide' : 'Show'} ${label.toLowerCase()}`}
            className="absolute right-3 top-1/2 -translate-y-1/2 rounded text-xs font-semibold text-slate-500 transition-colors hover:text-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            {reveal.shown ? 'Hide' : 'Show'}
          </button>
        ) : null}
      </div>

      {error ? (
        <p id={errorId} className="text-xs font-medium text-rose-600">
          {error}
        </p>
      ) : helper ? (
        <p id={helperId} className="text-xs leading-relaxed text-slate-500">
          {helper}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Live feedback for AC-01.1's "strong password" rule. It is decorative: the
 * requirements are announced through the field's `aria-describedby` helper
 * and its error message, so this is hidden from assistive technology.
 */
function StrengthMeter({ password }: { password: string }) {
  const { checks, score, level, label } = passwordStrength(password);

  const METER_TONES = [
    'bg-rose-500',
    'bg-rose-500',
    'bg-amber-500',
    'bg-indigo-600',
    'bg-emerald-500',
  ];
  const LABEL_TONES = [
    'text-rose-600',
    'text-rose-600',
    'text-amber-600',
    'text-indigo-600',
    'text-emerald-600',
  ];

  const rules = [
    { key: 'length', label: '8+ characters', ok: checks.length },
    { key: 'lower', label: 'a-z', ok: checks.lower },
    { key: 'upper', label: 'A-Z', ok: checks.upper },
    { key: 'digit', label: '0-9', ok: checks.digit },
    { key: 'special', label: '!@#', ok: checks.special },
  ];

  return (
    <div className="space-y-1.5 pt-1" aria-hidden="true">
      <div className="flex gap-1">
        {rules.map((rule, index) => (
          <span
            key={rule.key}
            className={`h-1 flex-1 rounded-full transition-colors ${
              index < score ? METER_TONES[level] : 'bg-slate-200'
            }`}
          />
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <p className={`text-xs font-medium ${LABEL_TONES[level]}`}>
          Password strength: {label}
        </p>

        <ul className="flex flex-wrap gap-x-3 gap-y-1 text-xs font-medium">
          {rules.map((rule) => (
            <li
              key={rule.key}
              className={`flex items-center gap-1 ${
                rule.ok ? 'text-emerald-600' : 'text-slate-400'
              }`}
            >
              <span>{rule.ok ? '✓' : '○'}</span>
              {rule.label}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** Matches the spinner the sign-in screen shows while submitting. */
function Spinner() {
  return (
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
  );
}
