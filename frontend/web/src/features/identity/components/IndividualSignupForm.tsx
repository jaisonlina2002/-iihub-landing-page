'use client';

import Link from 'next/link';
import { useState, type FormEvent, type ReactNode } from 'react';
import GoogleSignupButton from './GoogleSignupButton';
import { useAcceptedTerms } from '../useAcceptedTerms';
import { Field, Spinner, StrengthMeter } from './AuthField';
import { VERIFIED_EMAIL_HINT } from '@/shared/ui/VerifiedTick';
import {
  MOBILE_LENGTH,
  hasErrors,
  sanitizeErrorMessage,
  validateEmail,
  validateMobile,
  validateNamePart,
  validateSignup,
  type SignupField,
  type SignupValues,
} from '@shared/validation/signup';

export interface IndividualSignupFormProps {
  onSubmit?: (values: SignupValues) => void | Promise<void>;
  /** Called when the person picks "Organization" on the first step. */
  onChooseOrganisation?: () => void;
  /** Skip the account-type screen (the person already chose Individual). */
  startAtDetails?: boolean;
  termsHref?: string;
}

/**
 * The four steps of the sign-up flow, in order. Each one is its own sliding
 * screen and is validated before the person can move on, so the last screen
 * only ever asks for the password.
 */
const steps = [
  {
    title: 'Who is joining?',
    description: 'Pick the option that fits you best',
    icon: 'M16 11a3 3 0 1 0-2.9-3.7A5 5 0 0 1 14 10a5 5 0 0 1-.4 2A3 3 0 0 0 16 11zM8 12a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zm0 1.5c-2.7 0-6 1.3-6 4V19h12v-1.5c0-2.7-3.3-4-6-4zm8.5.3c1.9.4 4.5 1.5 4.5 3.7V19h-4v-1.5c0-1.4-.6-2.6-1.5-3.5.3-.1.7-.2 1-.2z',
  },
  {
    title: 'How can we reach you?',
    description: 'We will send a verification code to your email',
    icon: 'M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zm0 2v.5l8 5 8-5V7H4zm16 10V9.9l-8 5-8-5V17h16z',
  },
  {
    title: 'What should we call you?',
    description: 'Your name appears on your profile',
    icon: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm0 2c-3.3 0-8 1.7-8 5v1h16v-1c0-3.3-4.7-5-8-5z',
  },
  {
    title: 'Secure your account',
    description: 'Choose a strong password',
    icon: 'M12 2a5 5 0 0 1 5 5v3h1a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h1V7a5 5 0 0 1 5-5zm0 2a3 3 0 0 0-3 3v3h6V7a3 3 0 0 0-3-3zm0 10a2 2 0 0 0-1 3.7V19h2v-1.3A2 2 0 0 0 12 14z',
  },
] as const;

const LAST_STEP = steps.length - 1;

const SLIDE_CSS = `
@keyframes su-in-fwd { from { opacity: 0; transform: translateX(32px); } to { opacity: 1; transform: none; } }
@keyframes su-in-back { from { opacity: 0; transform: translateX(-32px); } to { opacity: 1; transform: none; } }
.su-fwd { animation: su-in-fwd 0.32s ease-out both; }
.su-back { animation: su-in-back 0.32s ease-out both; }
@media (prefers-reduced-motion: reduce) { .su-fwd, .su-back { animation: none; } }
`;

export default function IndividualSignupForm({
  onSubmit,
  onChooseOrganisation,
  startAtDetails = false,
  termsHref = '/terms',
}: IndividualSignupFormProps) {
  const [values, setValues] = useState<SignupValues>({
    firstName: '',
    lastName: '',
    email: '',
    mobile: '',
    password: '',
    confirmPassword: '',
    terms: false,
  });

  const [step, setStep] = useState(startAtDetails ? 1 : 0);
  const [direction, setDirection] = useState<'fwd' | 'back'>('fwd');
  const [touched, setTouched] = useState<
    Partial<Record<SignupField, boolean>>
  >({});
  /**
   * The name boxes get their own "the user tried to move on" flag. Set the
   * moment Next is clicked on the name step and left on afterwards, so a
   * correction re-validates live instead of waiting for another click.
   */
  const [nameAttempted, setNameAttempted] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useAcceptedTerms(() => set('terms', true));

  const validation = validateSignup(values);
  const canSubmit = !hasErrors(validation) && !submitting;

  function goTo(next: number) {
    setDirection(next > step ? 'fwd' : 'back');
    setStep(next);
  }

  function fieldError(field: SignupField): string | undefined {
    if (showErrors || touched[field]) return validation[field];
    return undefined;
  }

  /** First name is required; last name is only checked when typed. */
  const firstError = nameAttempted
    ? validateNamePart(values.firstName, 'First name')
    : undefined;
  const lastError =
    nameAttempted && values.lastName.trim() !== ''
      ? validateNamePart(values.lastName, 'Last name')
      : undefined;

  /**
   * Values change (a real interaction) - that is when a field counts as
   * touched. Un-touched fields never show an error before the user types.
   */
  function set<Field extends SignupField>(
    field: Field,
    value: SignupValues[Field]
  ) {
    setValues((previous) => ({ ...previous, [field]: value }));
    setFormError(null);
    // A change means the person interacted, so the field is "touched" and
    // live validation can speak. Blur alone never flags an empty field.
    setTouched((previous) =>
      previous[field] ? previous : { ...previous, [field]: true }
    );
  }

  /**
   * Advances one step, validating the step being left behind first.
   * Nothing is submitted from here - only the final step posts.
   */
  function goNext() {
    setFormError(null);

    // ---- Step 2: email and mobile ---------------------------------------
    if (step === 1) {
      const emailError = validateEmail(values.email);
      const mobileError = validateMobile(values.mobile);

      if (emailError || mobileError) {
        setTouched((previous) => ({ ...previous, email: true, mobile: true }));
        setFormError('Please check the highlighted fields.');
        return;
      }

      goTo(2);
      return;
    }

    // ---- Step 3: name ---------------------------------------------------
    if (step === 2) {
      const first = validateNamePart(values.firstName, 'First name');
      const last =
        values.lastName.trim() !== ''
          ? validateNamePart(values.lastName, 'Last name')
          : undefined;

      setNameAttempted(true);

      if (first || last) {
        setFormError('Please check your name.');
        return;
      }

      goTo(3);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    const result = validateSignup(values);

    if (hasErrors(result)) {
      setTouched({
        firstName: true,
        lastName: true,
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
      setFormError('Sign-up is not available right now. Please try again later.');
      return;
    }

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
      className="space-y-4"
      onSubmit={handleSubmit}
    >
      <style>{SLIDE_CSS}</style>

      {/* One screen at a time; the key restarts the slide on every step. */}
      {/* The wrapper clips the 32px slide so it never widens the page on a
          phone; its 8px of padding keeps focus rings at the edges visible. */}
      <div className="-mx-2 overflow-x-clip px-2">
        <div key={step} className={direction === 'fwd' ? 'su-fwd' : 'su-back'}>
        <div className="mb-4 flex flex-col items-center text-center">
          <span className="mb-2 flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-navy to-[#0b52bd] text-white shadow-lg shadow-brand-navy/30 [@media(max-height:700px)]:hidden">
            <svg viewBox="0 0 24 24" className="h-6 w-6" fill="currentColor" aria-hidden="true">
              <path d={steps[step].icon} />
            </svg>
          </span>
          <h2 className="font-heading text-xl font-extrabold tracking-tight text-slate-900">
            {steps[step].title}
          </h2>
          <p className="mt-0.5 text-sm text-slate-500 [@media(max-height:700px)]:hidden">
            {steps[step].description}
          </p>
        </div>

        {/* ------------------ Step 1: individual or organization ------- */}
        {step === 0 && (
          <section aria-label="Account type" className="grid gap-3">
            <TypeOption
              title="Individual"
              description="Students, researchers, mentors and professionals"
              onClick={() => goTo(1)}
              icon={
                <path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm0 2c-3.3 0-8 1.7-8 5v1h16v-1c0-3.3-4.7-5-8-5z" />
              }
            />
            <TypeOption
              title="Organization"
              description="Companies, colleges, institutes and research labs"
              onClick={() => onChooseOrganisation?.()}
              icon={
                <path d="M4 21V5a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v6h5a1 1 0 0 1 1 1v9h-2v-8h-4V6H6v15H4zm4-12h2v2H8V9zm0 4h2v2H8v-2zm0 4h2v2H8v-2z" />
              }
            />
          </section>
        )}

        {/* ------------------ Step 2: Google, email and mobile ---------- */}
        {step === 1 && (
          <section aria-label="Contact details" className="space-y-4">
            <GoogleSignupButton />

            <div className="flex items-center gap-3" aria-hidden="true">
              <span className="h-px flex-1 bg-slate-200" />
              <span className="text-xs font-medium uppercase tracking-wide text-muted">
                or sign up with email
              </span>
              <span className="h-px flex-1 bg-slate-200" />
            </div>

            <Field
              id="signup-email"
              label="Email Address"
              type="email"
              autoComplete="email"
              placeholder="yourname@email.com"
              value={values.email}
              error={fieldError('email')}
              helper={fieldError('email') ? undefined : VERIFIED_EMAIL_HINT}
              required
              onChange={(value) => set('email', value)}
            />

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
                  placeholder="98765 43210"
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
                  className="w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base text-slate-900 placeholder:text-slate-400 focus:border-brand-navy focus:outline-none focus:ring-4 focus:ring-brand-navy/10 sm:text-sm"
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

        {/* ------------------ Step 3: name ------------------------------ */}
        {step === 2 && (
          <section aria-label="Your name" className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                id="signup-first-name"
                label="First Name"
                type="text"
                autoComplete="given-name"
                placeholder="Your first name"
                value={values.firstName}
                error={firstError}
                required
                onChange={(value) => set('firstName', value)}
              />

              <Field
                id="signup-last-name"
                label="Last Name (optional)"
                type="text"
                autoComplete="family-name"
                placeholder="Your last name"
                value={values.lastName}
                error={lastError}
                onChange={(value) => set('lastName', value)}
              />
            </div>
          </section>
        )}

        {/* ------------------ Step 4: password setup ------------------- */}
        {step === 3 && (
          <section aria-label="Password setup" className="space-y-4">
            <div className="space-y-1.5">
              <Field
                id="signup-password"
                label="Password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                placeholder="At least 8 characters"
                value={values.password}
                error={fieldError('password')}
                required
                reveal={{
                  shown: showPassword,
                  onToggle: () => setShowPassword((value) => !value),
                }}
                onChange={(value) => set('password', value)}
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
              placeholder="Type it once more"
              value={values.confirmPassword}
              error={fieldError('confirmPassword')}
              required
              reveal={{
                shown: showConfirmPassword,
                onToggle: () => setShowConfirmPassword((value) => !value),
              }}
              onChange={(value) => set('confirmPassword', value)}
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
                    href="/privacy"
                    target="_blank"
                    rel="opener"
                    title="Opens in a new tab"
                    className="font-semibold text-orange-700 hover:underline"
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
        </div>
      </div>

      {formError && (
        <p
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm font-medium text-rose-700"
        >
          {formError}
        </p>
      )}

      {step > 0 && (
        <div className="flex gap-3">
          <button
            type="button"
            onClick={() => {
              setFormError(null);
              goTo(step - 1);
            }}
            disabled={submitting}
            className="flex-1 rounded-xl border border-slate-300 px-4 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            Back
          </button>

          {step < LAST_STEP ? (
            <button
              type="button"
              onClick={goNext}
              className="flex-1 rounded-xl bg-brand-navy px-4 py-3 text-sm font-semibold text-white shadow-sm hover:bg-brand-ink focus:outline-none focus:ring-2 focus:ring-brand-orange focus:ring-offset-2"
            >
              Continue
            </button>
          ) : (
            <button
              type="submit"
              disabled={!canSubmit}
              className="flex-1 rounded-xl bg-brand-navy px-4 py-3 text-sm font-semibold text-white shadow-sm hover:bg-brand-ink disabled:cursor-not-allowed disabled:bg-brand-navy/50"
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
      )}
    </form>
  );
}

/** One big choice card on the first step. */
function TypeOption({
  title,
  description,
  icon,
  onClick,
}: {
  title: string;
  description: string;
  icon: ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex w-full items-center gap-4 rounded-2xl border-2 border-slate-200 bg-white p-4 text-left transition-all hover:border-brand-navy hover:bg-brand-mist focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-orange/40"
    >
      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-brand-mist text-brand-navy transition-colors group-hover:bg-white">
        <svg viewBox="0 0 24 24" className="h-6 w-6" fill="currentColor" aria-hidden="true">
          {icon}
        </svg>
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-heading text-base font-bold text-slate-900">
          {title}
        </span>
        <span className="mt-0.5 block text-sm text-slate-500">{description}</span>
      </span>
      <svg
        viewBox="0 0 20 20"
        className="h-5 w-5 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-brand-navy"
        fill="currentColor"
        aria-hidden="true"
      >
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d="M7.2 4.2a1 1 0 0 1 1.4 0l5.1 5.1a1 1 0 0 1 0 1.4l-5.1 5.1a1 1 0 0 1-1.4-1.4L11.6 10 7.2 5.6a1 1 0 0 1 0-1.4z"
        />
      </svg>
    </button>
  );
}
