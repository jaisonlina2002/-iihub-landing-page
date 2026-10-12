'use client';

import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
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
  onSubmit?: (values: SignupValues) => void | Promise<void>;
  onStepChange?: (step: number) => void;
  termsHref?: string;
}

const steps = [
  { title: 'Personal Details', description: 'Tell us your name' },
  { title: 'Contact Details', description: 'How can we reach you?' },
  { title: 'Create Password', description: 'Secure your account' },
];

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

  function goNext() {
    setFormError(null);

    if (step === 0) {
      if (!firstName.trim() || !lastName.trim()) {
        setFormError('Please enter your first name and last name.');
        return;
      }

      const fullName = `${firstName.trim()} ${lastName.trim()}`;
      if (fullName.length > FULL_NAME_MAX_LENGTH) {
        setFormError(
          `Your full name must be ${FULL_NAME_MAX_LENGTH} characters or fewer.`
        );
        return;
      }

      set('fullName', fullName);
      setStep(1);
      return;
    }

    if (step === 1) {
      const errors = validateSignup(values);
      if (errors.email || errors.mobile) {
        setTouched((previous) => ({
          ...previous,
          email: true,
          mobile: true,
        }));
        setFormError('Please enter a valid email address and mobile number.');
        return;
      }

      setStep(2);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    const fullName = `${firstName.trim()} ${lastName.trim()}`.trim();
    const finalValues = { ...values, fullName };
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
            Step {step + 1} of 3
          </p>
          <p className="text-sm text-slate-500">
            {Math.round(((step + 1) / 3) * 100)}% complete
          </p>
        </div>

        <div
          className="h-2 overflow-hidden rounded-full bg-slate-100"
          role="progressbar"
          aria-valuemin={1}
          aria-valuemax={3}
          aria-valuenow={step + 1}
          aria-label="Signup progress"
        >
          <div
            className="h-full rounded-full bg-indigo-600 transition-all duration-300"
            style={{ width: `${((step + 1) / 3) * 100}%` }}
          />
        </div>

        <h2 className="mt-4 text-xl font-bold text-slate-900">
          {steps[step].title}
        </h2>
        <p className="mt-1 text-sm text-slate-500">
          {steps[step].description}
        </p>
      </div>

      {step === 0 && (
        <section
          key="personal"
          aria-label="Personal details"
          className="space-y-5"
        >
          <div>
            <Field
              id="signup-first-name"
              label="First Name"
              type="text"
              autoComplete="given-name"
              placeholder="Enter your first name"
              value={firstName}
              error={
                showErrors && !firstName.trim()
                  ? 'First name is required'
                  : undefined
              }
              required
              onChange={(value) => {
                setFirstName(value);
                setFormError(null);
              }}
            />
          </div>

          <Field
            id="signup-last-name"
            label="Last Name"
            type="text"
            autoComplete="family-name"
            placeholder="Enter your last name"
            value={lastName}
            error={
              showErrors && !lastName.trim()
                ? 'Last name is required'
                : undefined
            }
            required
            onChange={(value) => {
              setLastName(value);
              setFormError(null);
            }}
          />
        </section>
      )}

      {step === 1 && (
        <section
          key="contact"
          aria-label="Contact details"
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

          <Field
            id="signup-mobile"
            label="Mobile Number"
            type="tel"
            autoComplete="tel"
            inputMode="numeric"
            placeholder="Enter 10-digit mobile number"
            helper="10 digits starting 6, 7, 8 or 9."
            value={values.mobile}
            error={fieldError('mobile')}
            required
            maxLength={MOBILE_LENGTH}
            onChange={(value) =>
              set('mobile', value.replace(/\D/g, '').slice(0, MOBILE_LENGTH))
            }
            onBlur={() => touch('mobile')}
          />
        </section>
      )}

      {step === 2 && (
        <section
          key="password"
          aria-label="Password details"
          className="space-y-5"
        >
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
              onToggle: () =>
                setShowConfirmPassword((value) => !value),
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

        {step < 2 ? (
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