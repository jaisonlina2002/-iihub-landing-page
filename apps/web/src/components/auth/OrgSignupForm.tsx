'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { Field, SelectField, Spinner, StrengthMeter } from './AuthField';
import {
  ORGANISATION_TYPE_LABELS,
  ORGANISATION_TYPES,
  WORK_EMAIL_MESSAGE,
  isFreeMailDomain,
  normaliseWebsite,
  sanitizeOrgSignupError,
  validateOrgSignup,
  type OrgSignupValues,
} from '@/lib/validation/org';

export interface OrgSignupFormProps {
  /** Called once the form is valid. The page owns the API call and redirect. */
  onSubmit: (values: OrgSignupValues) => Promise<void>;
  loginHref?: string;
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

const SECTION_HEADING =
  'text-xs font-semibold uppercase tracking-wide text-brand-navy/70';

/**
 * Organisation registration (M2-4-12).
 *
 * Validation lives in `lib/validation/org.ts`. The free-mail refusal is
 * shown while typing, not after submit.
 */
export default function OrgSignupForm({
  onSubmit,
  loginHref = '/org/login',
  termsHref = '/terms',
  privacyHref = '/privacy',
}: OrgSignupFormProps) {
  const [values, setValues] = useState<OrgSignupValues>(EMPTY_VALUES);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);

  const errors = validateOrgSignup(values);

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

  const workEmailError =
    values.workEmail.includes('@') && isFreeMailDomain(values.workEmail)
      ? WORK_EMAIL_MESSAGE
      : fieldError('workEmail');

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    if (Object.keys(errors).length > 0) {
      setTouched(
        Object.keys(EMPTY_VALUES).reduce<Record<string, boolean>>(
          (all, key) => ({ ...all, [key]: true }),
          {}
        )
      );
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
    <form noValidate aria-busy={submitting} className="space-y-5" onSubmit={handleSubmit}>
      {formError ? (
        <p
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700"
        >
          {formError}
        </p>
      ) : null}

      {/* ---------------------------- Organisation --------------------- */}
      <section className="space-y-4 text-left" aria-labelledby="org-section">
        <h2 id="org-section" className={SECTION_HEADING}>
          Organisation
        </h2>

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
          onBlur={() => touch('organisationName')}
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
          onBlur={() => touch('organisationType')}
        />
      </section>

      {/* ------------------------------ Contact ------------------------ */}
      <section className="space-y-4 text-left" aria-labelledby="contact-section">
        <h2 id="contact-section" className={SECTION_HEADING}>
          Primary contact
        </h2>

        <Field
          id="org-contact-name"
          label="Contact person name"
          type="text"
          value={values.contactPersonName}
          placeholder="Priya Nair"
          autoComplete="name"
          maxLength={80}
          error={fieldError('contactPersonName')}
          required
          onChange={(value) => set('contactPersonName', value)}
          onBlur={() => touch('contactPersonName')}
        />

        <Field
          id="org-designation"
          label="Designation"
          type="text"
          value={values.designation}
          placeholder="Head of Research"
          autoComplete="organization-title"
          maxLength={80}
          error={fieldError('designation')}
          required
          onChange={(value) => set('designation', value)}
          onBlur={() => touch('designation')}
        />

        <Field
          id="org-work-email"
          label="Official work email"
          type="email"
          value={values.workEmail}
          placeholder="priya@acmeinnovations.in"
          autoComplete="email"
          inputMode="email"
          error={workEmailError}
          helper={
            workEmailError
              ? undefined
              : 'This address becomes your organisation sign-in, so use a company or institution domain — not a personal mailbox.'
          }
          required
          onChange={(value) => set('workEmail', value)}
          onBlur={() => touch('workEmail')}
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
          onBlur={() => touch('mobile')}
        />
      </section>

      {/* ---------------------------- Web presence -------------------- */}
      <div className="text-left">
        <Field
          id="org-website"
          label="Website"
          type="url"
          value={values.website}
          placeholder="acmeinnovations.in"
          autoComplete="url"
          error={fieldError('website')}
          helper="Optional. We will link to it from your organisation profile."
          onChange={(value) => set('website', value)}
          onBlur={() => touch('website')}
        />
      </div>

      {/* ------------------------------ Security ---------------------- */}
      <section className="space-y-4 text-left" aria-labelledby="security-section">
        <h2 id="security-section" className={SECTION_HEADING}>
          Security
        </h2>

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
          required
          onChange={(value) => set('confirmPassword', value)}
          onBlur={() => touch('confirmPassword')}
        />
      </section>

      {/* ------------------------------- Terms ------------------------ */}
      <div className="space-y-1.5 text-left">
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
        ) : null}
      </div>

      <button
        type="submit"
        disabled={submitting}
        className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand-navy px-4 py-3.5 text-sm font-semibold text-white shadow-lg shadow-brand-navy/25 transition-all duration-150 hover:-translate-y-px hover:bg-brand-ink hover:shadow-xl hover:shadow-brand-navy/30 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-orange/40 active:translate-y-0 active:scale-[0.99] disabled:translate-y-0 disabled:cursor-not-allowed disabled:bg-brand-navy/50 disabled:shadow-none"
      >
        {submitting ? (
          <>
            <Spinner />
            Creating organisation…
          </>
        ) : (
          'Create organisation account'
        )}
      </button>
    </form>
  );
}