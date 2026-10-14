'use client';

import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import GoogleSignupButton from './GoogleSignupButton';
import { Field, Spinner, StrengthMeter } from './AuthField';
import {
  FULL_NAME_MAX_LENGTH,
  MOBILE_LENGTH,
  hasErrors,
  sanitizeErrorMessage,
  validateEmail,
  validateMobile,
  validateNamePart,
  validateSignup,
  type SignupField,
  type SignupValues,
} from '@/lib/validation/signup';

export interface IndividualSignupFormProps {
  onSubmit?: (values: SignupValues) => void | Promise<void>;
  onStepChange?: (step: number) => void;
  termsHref?: string;
}

/**
 * The four steps of the individual registration flow, in order.
 *
 * Each step collects one thing and validates it before the user can move
 * on, so the last screen only ever asks for the password.
 */
const steps = [
  {
    title: 'Email or Google Sign-Up',
    description: 'Start with your email address',
  },
  {
    title: 'Personal Information',
    description: 'Tell us your name',
  },
  {
    title: 'Mobile Number',
    description: 'How can we reach you?',
  },
  {
    title: 'Password Setup',
    description: 'Secure your account',
  },
] as const;

const LAST_STEP = steps.length - 1;

export default function IndividualSignupForm({
  onSubmit,
  onStepChange,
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

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [step, setStep] = useState(0);
  const [touched, setTouched] = useState<
    Partial<Record<SignupField, boolean>>
  >({});
  /**
   * First and last name live outside `values` until step 1 is complete, so
   * they need their own "the user tried to move on" flag. Set the moment
   * Next is clicked on step 1 and left on afterwards, so a correction
   * re-validates live instead of waiting for another click.
   */
  const [nameAttempted, setNameAttempted] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Tell the parent page which step we are on (used to switch the animation)
  useEffect(() => {
    onStepChange?.(step);
  }, [step, onStepChange]);

  const validation = validateSignup(values);
  const canSubmit = !hasErrors(validation) && !submitting;

  function fieldError(field: SignupField): string | undefined {
    if (showErrors || touched[field]) return validation[field];
    return undefined;
  }

  /** Both name boxes are validated the moment the user tries to advance. */
  const firstError = nameAttempted
    ? validateNamePart(firstName, 'First name')
    : undefined;
  const lastError = nameAttempted
    ? validateNamePart(lastName, 'Last name')
    : undefined;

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

  /** Joins the two name boxes the way the API wants it. */
  function composeFullName(): string {
    return `${firstName.trim()} ${lastName.trim()}`.trim();
  }

  /**
   * Advances one step, validating the step being left behind first.
   * Nothing is submitted from here — only the final step posts.
   */
  function goNext() {
    setFormError(null);

    // ---- Step 0: email ------------------------------------------------
    if (step === 0) {
      const error = validateEmail(values.email);
      if (error) {
        touch('email');
        setFormError(error);
        return;
      }
      setStep(1);
      return;
    }

    // ---- Step 1: personal information ---------------------------------
    if (step === 1) {
      const first = validateNamePart(firstName, 'First name');
      const last = validateNamePart(lastName, 'Last name');

      if (first || last) {
        setNameAttempted(true);
        setFormError('Please check your first and last name.');
        return;
      }

      const fullName = composeFullName();
      if (fullName.length > FULL_NAME_MAX_LENGTH) {
        setNameAttempted(true);
        setFormError(
          `Your full name must be ${FULL_NAME_MAX_LENGTH} characters or fewer.`
        );
        return;
      }

      setNameAttempted(true);
      set('fullName', fullName);
      setStep(2);
      return;
    }

    // ---- Step 2: mobile number ----------------------------------------
    if (step === 2) {
      const error = validateMobile(values.mobile);
      if (error) {
        touch('mobile');
        setFormError(error);
        return;
      }
      setStep(3);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    const finalValues = { ...values, fullName: composeFullName() };
    setValues(finalValues);

    const result = validateSignup(finalValues);

    if (hasErrors(result)) {
      setTouched({
        fullName: true,
        email: true,
        mobile: true,
        password: true,
        confirmPassword: true,
        terms: true,
      });
      setNameAttempted(true);
      setShowErrors(true);
      setFormError('Please check the highlighted fields.');
      return;
    }

    setShowErrors(false);
    if (!onSubmit) {
      setFormError('Signup is not connected yet. Please try again later.');
      return;
    }

    setSubmitting(true);
    try {
      await onSubmit(finalValues);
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
      <div className="mb-6">
        <div className="mb-3 flex items-center justify-between">
          <p className="text-sm font-semibold text-indigo-600">
            Step {step + 1} of {steps.length}
          </p>
          <p className="text-sm text-slate-500">
            {Math.round(((step + 1) / steps.length) * 100)}% complete
          </p>
        </div>

        <div
          className="h-2 overflow-hidden rounded-full bg-slate-100"
          role="progressbar"
          aria-valuemin={1}
          aria-valuemax={steps.length}
          aria-valuenow={step + 1}
          aria-label="Signup progress"
        >
          <div
            className="h-full rounded-full bg-indigo-600 transition-all duration-300"
            style={{ width: `${((step + 1) / steps.length) * 100}%` }}
          />
        </div>

        <h2 className="mt-4 text-xl font-bold text-slate-900">
          {steps[step].title}
        </h2>
        <p className="mt-1 text-sm text-slate-500">{steps[step].description}</p>
      </div>

      {/* ---------------------- Step 1 of 4: email / Google -------------- */}
      {step === 0 && (
        <section
          key="email"
          aria-label="Email or Google sign-up"
          className="space-y-5"
        >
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
        </section>
      )}

      {/* ---------------------- Step 2 of 4: personal information -------- */}
      {step === 1 && (
        <section
          key="personal"
          aria-label="Personal information"
          className="space-y-5"
        >
          <Field
            id="signup-first-name"
            label="First Name"
            type="text"
            autoComplete="given-name"
            placeholder="Enter your first name"
            value={firstName}
            error={firstError}
            required
            onChange={(value) => {
              setFirstName(value);
              setFormError(null);
            }}
          />

          <Field
            id="signup-last-name"
            label="Last Name"
            type="text"
            autoComplete="family-name"
            placeholder="Enter your last name"
            value={lastName}
            error={lastError}
            required
            onChange={(value) => {
              setLastName(value);
              setFormError(null);
            }}
          />
        </section>
      )}

      {/* ---------------------- Step 3 of 4: mobile number --------------- */}
      {step === 2 && (
        <section
          key="mobile"
          aria-label="Mobile number"
          className="space-y-5"
        >
          <div>
            <label
              htmlFor="signup-mobile"
              className="mb-1.5 block text-sm font-medium text-slate-700"
            >
              Mobile Number
            </label>

            {/* +91 is fixed: every account is an Indian number, so the
                prefix is decorative and the user types only the 10 digits.
                aria-hidden keeps screen readers from reading
                "+91 98765...", while the input's own label still says
                "Mobile Number". */}
            <div className="flex items-stretch gap-2">
              <span
                aria-hidden="true"
                className="flex select-none items-center rounded-xl border border-slate-300 bg-slate-50 px-3 text-sm font-semibold text-slate-600"
              >
                +91
              </span>

              <input
                id="signup-mobile"
                name="mobile"
                type="tel"
                autoComplete="tel-national"
                inputMode="numeric"
                placeholder="Enter your mobile number"
                value={values.mobile}
                required
                maxLength={MOBILE_LENGTH}
                aria-required="true"
                aria-invalid={fieldError('mobile') ? true : undefined}
                aria-describedby={
                  fieldError('mobile')
                    ? 'signup-mobile-error'
                    : 'signup-mobile-help'
                }
                onChange={(event) =>
                  set(
                    'mobile',
                    event.target.value.replace(/\D/g, '').slice(0, MOBILE_LENGTH)
                  )
                }
                onBlur={() => touch('mobile')}
                className="w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-4 focus:ring-indigo-500/10 sm:text-sm"
              />
            </div>

            <p
              id="signup-mobile-help"
              className="mt-1.5 text-xs text-slate-500"
            >
              10 digits starting 6, 7, 8 or 9.
            </p>

            {fieldError('mobile') ? (
              <p
                id="signup-mobile-error"
                className="mt-1.5 text-xs font-medium text-rose-600"
              >
                {fieldError('mobile')}
              </p>
            ) : null}
          </div>
        </section>
      )}

      {/* ---------------------- Step 4 of 4: password setup -------------- */}
      {step === 3 && (
        <section key="password" aria-label="Password setup" className="space-y-5">
          <div className="space-y-1.5">
            <Field
              id="signup-password"
              label="Password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              placeholder="Create a password"
              value={values.password}
              error={fieldError('password')}
              required
              reveal={{
                shown: showPassword,
                onToggle: () => setShowPassword((value) => !value),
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
            type={showConfirmPassword ? 'text' : 'password'}
            autoComplete="new-password"
            placeholder="Re-enter your password"
            value={values.confirmPassword}
            error={fieldError('confirmPassword')}
            required
            reveal={{
              shown: showConfirmPassword,
              onToggle: () => setShowConfirmPassword((value) => !value),
            }}
            onChange={(value) => set('confirmPassword', value)}
            onBlur={() => touch('confirmPassword')}
          />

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
                  href="/privacy"
                  className="font-semibold text-indigo-600 hover:underline"
                >
                  Privacy Policy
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
        </section>
      )}

      {formError && (
        <p
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm font-medium text-rose-700"
        >
          {formError}
        </p>
      )}

      <div className="flex gap-3">
        {step > 0 && (
          <button
            type="button"
            onClick={() => {
              setFormError(null);
              setStep((current) => current - 1);
            }}
            disabled={submitting}
            className="flex-1 rounded-xl border border-slate-300 px-4 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            Back
          </button>
        )}

        {step < LAST_STEP ? (
          <button
            type="button"
            onClick={goNext}
            className="flex-1 rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2"
          >
            Next
          </button>
        ) : (
          <button
            type="submit"
            disabled={!canSubmit}
            className="flex-1 rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-indigo-400"
          >
            {submitting ? (
              <span className="flex items-center justify-center gap-2">
                <Spinner />
                Creating account...
              </span>
            ) : (
              'Sign Up Free'
            )}
          </button>
        )}
      </div>

      <p className="text-center text-xs text-slate-500">
        Your information will be used to create your account.
      </p>
    </form>
  );
}
