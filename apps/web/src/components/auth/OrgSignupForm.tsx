'use client';

import Link from 'next/link';
import { useRef, useState, type FormEvent } from 'react';
import { Field, SelectField, Spinner, StrengthMeter } from './AuthField';
import {
  ORGANISATION_TYPE_LABELS,
  ORGANISATION_TYPES,
  ORG_DESIGNATION_MAX_LENGTH,
  ORG_NAME_MAX_LENGTH,
  WORK_EMAIL_MESSAGE,
  isFreeMailDomain,
  normaliseWebsite,
  sanitizeOrgSignupError,
  validateOrgSignup,
  type OrgSignupField,
  type OrgSignupValues,
} from '@/lib/validation/org';

export interface OrgSignupFormProps {
  /** Called once the form is valid. The page owns the API call and redirect. */
  onSubmit: (values: OrgSignupValues) => Promise<void>;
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
 * The four registration steps.
 *
 * `fields` drives both the per-step gate and the "jump to the first step
 * with a problem" behaviour on submit, so the grouping cannot drift out of
 * sync with the rendered inputs - add a field here and the gate follows.
 */
interface SignupStep {
  /** 1-based, matching the number the progress indicator prints. */
  number: number;
  title: string;
  summary: string;
  fields: readonly OrgSignupField[];
}

const STEPS: readonly SignupStep[] = [
  {
    number: 1,
    title: 'Organisation details',
    summary: 'What you are registering, and how it is classified.',
    fields: ['organisationName', 'organisationType'],
  },
  {
    number: 2,
    title: 'Primary contact',
    summary: 'The administrator we contact about this organisation.',
    fields: ['contactPersonName', 'designation', 'workEmail'],
  },
  {
    number: 3,
    title: 'Contact information',
    summary: 'A mobile number for verification, plus your public site.',
    fields: ['mobile', 'website'],
  },
  {
    number: 4,
    title: 'Security and account creation',
    summary: 'Choose a password, accept the terms, and create the account.',
    fields: ['password', 'confirmPassword', 'terms'],
  },
];

/** DOM id per field, so focus can be moved to the first invalid control. */
const FIELD_IDS: Record<OrgSignupField, string> = {
  organisationName: 'org-name',
  organisationType: 'org-type',
  contactPersonName: 'org-contact-name',
  designation: 'org-designation',
  workEmail: 'org-work-email',
  mobile: 'org-mobile',
  website: 'org-website',
  password: 'org-password',
  confirmPassword: 'org-confirm-password',
  terms: 'org-terms',
};

/**
 * Primary action styling. Shared by "Next" and the final submit so the
 * forward affordance never changes colour or shape between steps.
 */
const PRIMARY_BUTTON =
  'flex w-full items-center justify-center gap-2 rounded-xl bg-brand-navy px-5 py-3.5 text-sm font-semibold text-white shadow-lg shadow-brand-navy/25 transition-all duration-150 hover:-translate-y-px hover:bg-brand-ink hover:shadow-xl hover:shadow-brand-navy/30 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-orange/40 active:translate-y-0 active:scale-[0.99] disabled:translate-y-0 disabled:cursor-not-allowed disabled:bg-brand-navy/50 disabled:shadow-none sm:w-auto';

const BACK_BUTTON =
  'flex w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-700 transition-colors hover:border-slate-400 hover:bg-slate-50 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-orange/30 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto sm:py-3.5';

/**
 * Organisation registration (M2-4-12), as a four-step wizard.
 *
 * ONE `values` object is held for the whole form and never reset while
 * navigating, so anything typed on step 1 is still there on step 4 - the
 * steps only decide which slice of it is on screen.
 *
 * Validation lives in `lib/validation/org.ts`; this component does not
 * re-implement a single rule. `validateOrgSignup` is recomputed on every
 * render and each step simply gates on its own slice of the result, so the
 * per-step gate, the inline errors and the final submit can never disagree.
 *
 * The free-mail refusal is shown while typing, not after submit.
 */
export default function OrgSignupForm({
  onSubmit,
  termsHref = '/terms',
  privacyHref = '/privacy',
}: OrgSignupFormProps) {
  const [values, setValues] = useState<OrgSignupValues>(EMPTY_VALUES);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [stepIndex, setStepIndex] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);

  const stepHeadingRef = useRef<HTMLHeadingElement | null>(null);

  const errors = validateOrgSignup(values);
  const step = STEPS[stepIndex];
  const isFinalStep = stepIndex === STEPS.length - 1;

  /** Errors on the fields this step shows - what blocks "Next". */
  const stepErrors = step.fields.filter((field) => errors[field]);

  function set<K extends keyof OrgSignupValues>(key: K, value: OrgSignupValues[K]) {
    setValues((current) => ({ ...current, [key]: value }));
    setFormError(null);
  }

  function touch(key: keyof OrgSignupValues) {
    setTouched((current) => ({ ...current, [key]: true }));
  }

  function fieldError(key: keyof OrgSignupValues): string | undefined {
    return touched[key] ? errors[key] : undefined;
  }

  /** Marks a set of fields as seen, so their errors become visible. */
  function touchFields(fields: readonly (keyof OrgSignupValues)[]) {
    setTouched((current) => {
      const next = { ...current };
      for (const field of fields) next[field] = true;
      return next;
    });
  }

  /** Moves focus to a control by DOM id, if it is currently rendered. */
  function focusField(key: OrgSignupField) {
    document.getElementById(FIELD_IDS[key])?.focus();
  }

  /** Moves to another step and lands focus on its heading. */
  function goToStep(next: number) {
    setStepIndex(next);
    // Focus follows the step change so keyboard and screen-reader users
    // arrive at the new content instead of staying on the old button.
    window.requestAnimationFrame(() => stepHeadingRef.current?.focus());
  }

  const workEmailError =
    values.workEmail.includes('@') && isFreeMailDomain(values.workEmail)
      ? WORK_EMAIL_MESSAGE
      : fieldError('workEmail');

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    // "Next" on steps 1-3: gate on THIS step only. Back never blocks.
    if (!isFinalStep) {
      touchFields(step.fields);
      if (stepErrors.length > 0) {
        focusField(stepErrors[0]);
        return;
      }

      goToStep(stepIndex + 1);
      return;
    }

    setFormError(null);

    if (Object.keys(errors).length > 0) {
      touchFields(Object.keys(EMPTY_VALUES) as (keyof OrgSignupValues)[]);

      // Send the person to the EARLIEST step still holding a problem,
      // rather than failing silently on the last one.
      const firstBadIndex = STEPS.findIndex((candidate) =>
        candidate.fields.some((field) => errors[field])
      );
      const badField = STEPS[firstBadIndex]?.fields.find((field) => errors[field]);

      if (badField) {
        if (firstBadIndex !== stepIndex) {
          setStepIndex(firstBadIndex);
          // Deferred: the target step is not in the DOM until it renders.
          window.requestAnimationFrame(() => focusField(badField));
        } else {
          focusField(badField);
        }
      }

      return;
    }

    setSubmitting(true);
    try {
      await onSubmit({
        ...values,
        website: normaliseWebsite(values.website),
        workEmail: values.workEmail.trim(),
      });
    } catch (failure) {
      setFormError(sanitizeOrgSignupError(failure));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form
      noValidate
      aria-busy={submitting}
      className="space-y-5 text-left"
      onSubmit={handleSubmit}
    >
      {formError ? (
        <p
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700"
        >
          {formError}
        </p>
      ) : null}

      {/* ------------------------------ Progress ----------------------- */}
      <div className="space-y-2.5">
        {/*
          `role="status"` so moving between steps is announced without
          stealing focus from the control the person was using.
        */}
        <p
          role="status"
          className="text-xs font-semibold uppercase tracking-wide text-brand-navy/70"
        >
          Step {step.number} of {STEPS.length}
        </p>

        <ol aria-hidden="true" className="flex gap-1.5">
          {STEPS.map((candidate) => (
            <li
              key={candidate.number}
              className={[
                'h-1.5 flex-1 rounded-full transition-colors',
                candidate.number < step.number
                  ? 'bg-brand-navy'
                  : candidate.number === step.number
                    ? 'bg-brand-orange'
                    : 'bg-slate-200',
              ].join(' ')}
            />
          ))}
        </ol>

        <div className="space-y-1">
          <h2
            id="org-signup-step-title"
            ref={stepHeadingRef}
            tabIndex={-1}
            className="font-heading text-lg font-bold tracking-tight text-brand-ink outline-none sm:text-xl"
          >
            {step.title}
          </h2>
          <p className="text-sm leading-relaxed text-slate-500">{step.summary}</p>
        </div>
      </div>

      {/* ------------------------------- Fields ------------------------ */}
      <section className="space-y-4" aria-labelledby="org-signup-step-title">
        {step.number === 1 ? (
          <>
            <Field
              id="org-name"
              label="Organisation name"
              type="text"
              value={values.organisationName}
              placeholder="Enter your organisation name"
              autoComplete="organization"
              maxLength={ORG_NAME_MAX_LENGTH}
              error={fieldError('organisationName')}
              helper={`Required. Up to ${ORG_NAME_MAX_LENGTH} characters, as registered.`}
              required
              onChange={(value) => set('organisationName', value)}
              onBlur={() => touch('organisationName')}
            />

            <SelectField
              id="org-type"
              label="Organisation type"
              value={values.organisationType}
              options={TYPE_OPTIONS}
              placeholder="Choose one"
              error={fieldError('organisationType')}
              helper="Required. Choose the category that best describes your organisation."
              required
              onChange={(value) => set('organisationType', value)}
              onBlur={() => touch('organisationType')}
            />
          </>
        ) : null}

        {step.number === 2 ? (
          <>
            <Field
              id="org-contact-name"
              label="Contact person name"
              type="text"
              value={values.contactPersonName}
              placeholder="Enter your full name"
              autoComplete="name"
              maxLength={80}
              error={fieldError('contactPersonName')}
              helper="Required. The administrator responsible for this account."
              required
              onChange={(value) => set('contactPersonName', value)}
              onBlur={() => touch('contactPersonName')}
            />

            <Field
              id="org-designation"
              label="Designation"
              type="text"
              value={values.designation}
              placeholder="Enter your designation"
              autoComplete="organization-title"
              maxLength={ORG_DESIGNATION_MAX_LENGTH}
              error={fieldError('designation')}
              helper={`Required. Your role inside the organisation, up to ${ORG_DESIGNATION_MAX_LENGTH} characters.`}
              required
              onChange={(value) => set('designation', value)}
              onBlur={() => touch('designation')}
            />

            <Field
              id="org-work-email"
              label="Official work email"
              type="email"
              value={values.workEmail}
              placeholder="Enter your organisation email"
              autoComplete="email"
              inputMode="email"
              error={workEmailError}
              helper={
                workEmailError
                  ? undefined
                  : 'Required. This becomes your organisation sign-in, so use a company or institution domain — not a personal mailbox.'
              }
              required
              onChange={(value) => set('workEmail', value)}
              onBlur={() => touch('workEmail')}
            />
          </>
        ) : null}

        {step.number === 3 ? (
          <>
            <Field
              id="org-mobile"
              label="Mobile"
              type="tel"
              prefix="+91"
              value={values.mobile}
              placeholder="Enter your mobile number"
              autoComplete="tel-national"
              inputMode="tel"
              maxLength={12}
              error={fieldError('mobile')}
              helper="Required. A 10-digit Indian number, starting 6 to 9. Verification codes are sent here."
              required
              onChange={(value) => set('mobile', value)}
              onBlur={() => touch('mobile')}
            />

            <Field
              id="org-website"
              label="Website"
              type="url"
              value={values.website}
              placeholder="Enter your website"
              autoComplete="url"
              error={fieldError('website')}
              helper="Optional. We will link to it from your organisation profile."
              onChange={(value) => set('website', value)}
              onBlur={() => touch('website')}
            />
          </>
        ) : null}

        {step.number === 4 ? (
          <>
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
                onBlur={() => touch('password')}
              />

              <StrengthMeter password={values.password} />
            </div>

            <Field
              id="org-confirm-password"
              label="Confirm password"
              type="password"
              value={values.confirmPassword}
              placeholder="Re-enter the password"
              autoComplete="new-password"
              error={fieldError('confirmPassword')}
              helper="Required. Must match the password above."
              required
              onChange={(value) => set('confirmPassword', value)}
              onBlur={() => touch('confirmPassword')}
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
                  onBlur={() => touch('terms')}
                  className="mt-0.5 h-4 w-4 cursor-pointer rounded border-slate-300 text-brand-navy focus:ring-brand-orange focus:ring-offset-1"
                />
                <span>
                  I agree to the{' '}
                  <Link
                    href={termsHref}
                    className="rounded font-semibold text-brand-navy underline-offset-4 transition-colors hover:text-brand-orange hover:underline"
                  >
                    Terms &amp; Conditions
                  </Link>{' '}
                  and the{' '}
                  <Link
                    href={privacyHref}
                    className="rounded font-semibold text-brand-navy underline-offset-4 transition-colors hover:text-brand-orange hover:underline"
                  >
                    Privacy Policy
                  </Link>
                </span>
              </label>

              {fieldError('terms') ? (
                <p id="org-terms-error" className="text-xs font-medium text-rose-600">
                  {fieldError('terms')}
                </p>
              ) : (
                <p className="text-xs text-slate-500">
                  Required before the account can be created.
                </p>
              )}
            </div>
          </>
        ) : null}
      </section>

      {/* ----------------------------- Navigation ---------------------- */}
      {/*
        Column-reverse on mobile puts the primary action on top; from sm up
        the row reads Back ... Next / Create account.
      */}
      <div className="flex flex-col-reverse gap-3 border-t border-slate-100 pt-5 sm:flex-row sm:items-center sm:justify-between">
        {stepIndex > 0 ? (
          <button
            type="button"
            onClick={() => goToStep(stepIndex - 1)}
            disabled={submitting}
            className={BACK_BUTTON}
          >
            Back
          </button>
        ) : (
          <span aria-hidden="true" className="hidden sm:block" />
        )}

        {isFinalStep ? (
          <button type="submit" disabled={submitting} className={PRIMARY_BUTTON}>
            {submitting ? (
              <>
                <Spinner />
                Creating organisation…
              </>
            ) : (
              'Create organisation account'
            )}
          </button>
        ) : (
          <button type="submit" className={PRIMARY_BUTTON}>
            Next
          </button>
        )}
      </div>
    </form>
  );
}
