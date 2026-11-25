'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import AuthHeading, { ICONS } from './AuthHeading';
import { useAcceptedTerms } from '../useAcceptedTerms';
import { Field, SelectField, Spinner, StrengthMeter } from './AuthField';
import {
  ORGANISATION_TYPE_LABELS,
  ORGANISATION_TYPES,
  WORK_EMAIL_MESSAGE,
  isFreeMailDomain,
  normaliseWebsite,
  sanitizeOrgSignupError,
  validateOrgSignup,
  type OrgSignupField,
  type OrgSignupValues,
} from '@shared/validation/org';

export interface OrgSignupFormProps {
  /** Called once the form is valid. The page owns the API call and redirect. */
  onSubmit: (values: OrgSignupValues) => Promise<void>;
  /** Where "Not an organization?" goes. */
  individualHref?: string;
  termsHref?: string;
  privacyHref?: string;
}

const TYPE_OPTIONS = ORGANISATION_TYPES.map((value) => ({
  value,
  label: ORGANISATION_TYPE_LABELS[value],
}));

const EMPTY_VALUES: OrgSignupValues = {
  organisationName: '',
  organisationType: '',
  contactPersonName: '',
  designation: '',
  workEmail: '',
  mobile: '',
  website: '',
  password: '',
  confirmPassword: '',
  terms: false,
};

/**
 * The four sliding steps. Each lists the fields it owns, so Continue can
 * validate exactly that step and nothing else.
 */
const STEPS: ReadonlyArray<{
  title: string;
  description: string;
  icon: string;
  fields: readonly OrgSignupField[];
}> = [
  {
    title: 'Your organisation',
    description: 'Tell us who you are registering',
    icon: 'M4 21V5a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v6h5a1 1 0 0 1 1 1v9h-2v-8h-4V6H6v15H4zm4-12h2v2H8V9zm0 4h2v2H8v-2zm0 4h2v2H8v-2z',
    fields: ['organisationName', 'organisationType', 'website'],
  },
  {
    title: 'Primary contact',
    description: 'The person who will manage this account',
    icon: ICONS.user,
    fields: ['contactPersonName', 'designation'],
  },
  {
    title: 'Work email and mobile',
    description: 'We will send a verification code to your work email',
    icon: 'M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zm0 2v.5l8 5 8-5V7H4zm16 10V9.9l-8 5-8-5V17h16z',
    fields: ['workEmail', 'mobile'],
  },
  {
    title: 'Secure your account',
    description: 'Choose a strong password',
    icon: ICONS.lock,
    fields: ['password', 'confirmPassword', 'terms'],
  },
];

const LAST_STEP = STEPS.length - 1;

const SLIDE_CSS = `
@keyframes su-in-fwd { from { opacity: 0; transform: translateX(32px); } to { opacity: 1; transform: none; } }
@keyframes su-in-back { from { opacity: 0; transform: translateX(-32px); } to { opacity: 1; transform: none; } }
.su-fwd { animation: su-in-fwd 0.32s ease-out both; }
.su-back { animation: su-in-back 0.32s ease-out both; }
@media (prefers-reduced-motion: reduce) { .su-fwd, .su-back { animation: none; } }
`;

/**
 * Organisation registration (M2-4-12), one sliding screen per step.
 *
 * VALIDATION LIVES IN `lib/validation/org.ts`, NOT HERE. This component only
 * decides WHEN to show a message; `validateOrgSignup` decides WHAT it says.
 *
 * The one rule that shapes the screen is the free-mail block. It is shown
 * while the person is still TYPING rather than after they continue -
 * telling someone their Gmail address is unusable only once they have filled
 * in the other fields is how you get a support ticket.
 */
export default function OrgSignupForm({
  onSubmit,
  individualHref = '/signup?type=individual',
  termsHref = '/terms',
  privacyHref = '/privacy',
}: OrgSignupFormProps) {
  const [values, setValues] = useState<OrgSignupValues>(EMPTY_VALUES);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [step, setStep] = useState(0);
  const [direction, setDirection] = useState<'fwd' | 'back'>('fwd');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);

  useAcceptedTerms(() => set('terms', true));

  const errors = validateOrgSignup(values);

  function goTo(next: number) {
    setDirection(next > step ? 'fwd' : 'back');
    setStep(next);
    setFormError(null);
  }

  /**
   * Values change (a real interaction) - that is when a field counts as
   * touched. Un-touched fields never show an error before the user types.
   */
  function set<K extends keyof OrgSignupValues>(key: K, value: OrgSignupValues[K]) {
    setValues((current) => ({ ...current, [key]: value }));
    // A new value invalidates the previous form-level failure.
    setFormError(null);
    // A change means the person interacted, so the field is "touched" and
    // live validation can speak. Blur alone never flags an empty field.
    setTouched((current) =>
      current[key] ? current : { ...current, [key]: true }
    );
  }

  function fieldError(key: keyof OrgSignupValues): string | undefined {
    return touched[key] ? errors[key] : undefined;
  }

  /**
   * The free-mail refusal fires the moment a public domain is complete,
   * without waiting for a blur or a Continue. Every other rule waits.
   */
  const freeMail =
    values.workEmail.includes('@') && isFreeMailDomain(values.workEmail);
  const workEmailError = freeMail ? WORK_EMAIL_MESSAGE : fieldError('workEmail');

  /** Does the current step still have a problem? */
  function stepHasError(index: number): boolean {
    return STEPS[index].fields.some(
      (field) => errors[field] || (field === 'workEmail' && freeMail)
    );
  }

  function goNext() {
    setFormError(null);

    if (stepHasError(step)) {
      setTouched((current) =>
        STEPS[step].fields.reduce<Record<string, boolean>>(
          (all, field) => ({ ...all, [field]: true }),
          { ...current }
        )
      );
      setFormError('Please check the highlighted fields.');
      return;
    }

    goTo(step + 1);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    if (Object.keys(errors).length > 0) {
      // Show every error at once rather than one per submit, and jump back to
      // the first step that has a problem.
      setTouched(
        Object.keys(EMPTY_VALUES).reduce<Record<string, boolean>>(
          (all, key) => ({ ...all, [key]: true }),
          {}
        )
      );
      const firstBad = STEPS.findIndex((_, index) => stepHasError(index));
      if (firstBad !== -1 && firstBad !== step) goTo(firstBad);
      setFormError('Please check the highlighted fields.');
      return;
    }

    setSubmitting(true);
    try {
      await onSubmit({
        ...values,
        // A bare domain is stored absolute, so it can be used as an href.
        website: normaliseWebsite(values.website),
        workEmail: values.workEmail.trim(),
      });
    } catch (failure) {
      // A 409 here is the duplicate-domain refusal; nothing else leaks.
      setFormError(sanitizeOrgSignupError(failure));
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
        <AuthHeading
          icon={STEPS[step].icon}
          title={STEPS[step].title}
          subtitle={STEPS[step].description}
        />

        {/* ------------------ Step 1: organisation ------------------ */}
        {step === 0 && (
          <section aria-label="Organisation" className="space-y-4">
            <Field
              id="org-name"
              label="Organisation name"
              type="text"
              value={values.organisationName}
              placeholder="Acme Innovations Pvt Ltd"
              autoComplete="organization"
              maxLength={120}
              error={fieldError('organisationName')}
              required
              onChange={(value) => set('organisationName', value)}
            />

            <SelectField
              id="org-type"
              label="Organisation type"
              value={values.organisationType}
              options={TYPE_OPTIONS}
              placeholder="Choose one"
              error={fieldError('organisationType')}
              required
              onChange={(value) => set('organisationType', value)}
            />

            <Field
              id="org-website"
              label="Website (optional)"
              type="url"
              value={values.website}
              placeholder="acmeinnovations.in"
              autoComplete="url"
              error={fieldError('website')}
              onChange={(value) => set('website', value)}
            />
          </section>
        )}

        {/* ------------------ Step 2: primary contact --------------- */}
        {step === 1 && (
          <section aria-label="Primary contact" className="space-y-4">
            <Field
              id="org-contact-name"
              label="Contact person name"
              type="text"
              value={values.contactPersonName}
              placeholder="Full name"
              autoComplete="name"
              maxLength={80}
              error={fieldError('contactPersonName')}
              required
              onChange={(value) => set('contactPersonName', value)}
            />

            <Field
              id="org-designation"
              label="Designation"
              type="text"
              value={values.designation}
              placeholder="e.g. Head of Research"
              autoComplete="organization-title"
              maxLength={80}
              error={fieldError('designation')}
              required
              onChange={(value) => set('designation', value)}
            />
          </section>
        )}

        {/* ------------------ Step 3: work email and mobile --------- */}
        {step === 2 && (
          <section aria-label="Work email and mobile" className="space-y-4">
            <Field
              id="org-work-email"
              label="Official work email"
              type="email"
              value={values.workEmail}
              placeholder="name@yourcompany.in"
              autoComplete="email"
              inputMode="email"
              error={workEmailError}
              helper={
                workEmailError
                  ? undefined
                  : 'This becomes your organisation sign-in, so use a company or institution domain, not a personal mailbox.'
              }
              required
              onChange={(value) => set('workEmail', value)}
            />

            <Field
              id="org-mobile"
              label="Mobile"
              type="tel"
              prefix="+91"
              value={values.mobile}
              placeholder="98765 43210"
              autoComplete="tel-national"
              inputMode="tel"
              maxLength={12}
              error={fieldError('mobile')}
              required
              onChange={(value) => set('mobile', value)}
            />
          </section>
        )}

        {/* ------------------ Step 4: password and terms ------------ */}
        {step === 3 && (
          <section aria-label="Password and terms" className="space-y-4">
            <div className="space-y-1">
              <Field
                id="org-password"
                label="Password"
                type="password"
                value={values.password}
                placeholder="At least 8 characters"
                autoComplete="new-password"
                error={fieldError('password')}
                required
                reveal={{
                  shown: showPassword,
                  onToggle: () => setShowPassword((shown) => !shown),
                }}
                onChange={(value) => set('password', value)}
              />

              {values.password ? <StrengthMeter password={values.password} /> : null}
            </div>

            <Field
              id="org-confirm-password"
              label="Confirm password"
              type="password"
              value={values.confirmPassword}
              placeholder="Type it once more"
              autoComplete="new-password"
              error={fieldError('confirmPassword')}
              required
              onChange={(value) => set('confirmPassword', value)}
            />

            <div className="space-y-1.5">
              <label
                htmlFor="org-terms"
                className="flex cursor-pointer items-start gap-2 text-sm text-slate-600"
              >
                <input
                  id="org-terms"
                  name="terms"
                  type="checkbox"
                  checked={values.terms}
                  required
                  aria-required="true"
                  aria-invalid={fieldError('terms') ? true : undefined}
                  aria-describedby={fieldError('terms') ? 'org-terms-error' : undefined}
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

              {fieldError('terms') ? (
                <p id="org-terms-error" className="text-xs font-medium text-rose-600">
                  {fieldError('terms')}
                </p>
              ) : null}
            </div>
          </section>
        )}
        </div>
      </div>

      {formError ? (
        <p
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm font-medium text-rose-700"
        >
          {formError}
        </p>
      ) : null}

      <div className="flex gap-3">
        {step > 0 && (
          <button
            type="button"
            onClick={() => goTo(step - 1)}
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
            className="flex-1 rounded-xl bg-brand-navy px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-brand-navy/25 transition-all hover:-translate-y-px hover:bg-brand-ink focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-orange/40"
          >
            Continue
          </button>
        ) : (
          <button
            type="submit"
            disabled={submitting}
            className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-brand-navy px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-brand-navy/25 transition-all hover:-translate-y-px hover:bg-brand-ink focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-orange/40 disabled:translate-y-0 disabled:cursor-not-allowed disabled:bg-brand-navy/50 disabled:shadow-none"
          >
            {submitting ? (
              <>
                <Spinner />
                Creating organisation…
              </>
            ) : (
              'Create account'
            )}
          </button>
        )}
      </div>

      {step === 0 ? (
        <p className="text-center text-xs text-slate-500">
          Not an organization?{' '}
          <Link
            href={individualHref}
            className="font-semibold text-orange-700 hover:text-orange-800 hover:underline"
          >
            Sign up as an individual
          </Link>
        </p>
      ) : null}
    </form>
  );
}
