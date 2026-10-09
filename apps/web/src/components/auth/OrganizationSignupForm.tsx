'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { Field, Spinner, StrengthMeter } from './AuthField';
import WhoYouAreSelector, {
  type OrganizationType,
} from './WhoYouAreSelector';
import {
  FULL_NAME_MAX_LENGTH,
  MOBILE_LENGTH,
  hasErrors,
  sanitizeErrorMessage,
  validateConfirmPassword,
  validateEmail,
  validateFullName,
  validateMobile,
  validatePassword,
  validateTerms,
} from '@/lib/validation/signup';

/** Everything the organization registration form collects. */
export interface OrgSignupValues {
  organizationType: OrganizationType | '';
  organizationName: string;
  registrationId: string;
  adminContact: string;
  domainEmail: string;
  mobile: string;
  password: string;
  confirmPassword: string;
  terms: boolean;
}

export type OrgSignupField = keyof OrgSignupValues;
export type OrgSignupErrors = Partial<Record<OrgSignupField, string>>;

export interface OrganizationSignupFormProps {
  /**
   * Called with the form values once they pass client validation. Wire it to
   * `POST /api/auth/register` from the sign-up page - this component never
   * talks to the network itself.
   */
  onSubmit?: (values: OrgSignupValues) => void | Promise<void>;
  /** Where the `Terms & Conditions` link goes. */
  termsHref?: string;
}

/** Longest organization name we accept, mirroring `FULL_NAME_MAX_LENGTH`. */
const ORGANIZATION_NAME_MAX_LENGTH = 150;

/**
 * Registration / tax identifiers differ by country and entity type
 * (CIN, GSTIN, UPI, CIK, ...), so this checks the shape rather than one
 * format: 4-40 characters, letters or digits, optionally separated by
 * `-` or `/`.
 */
const REGISTRATION_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9-/{]{3,39}$/;

export function validateOrganizationName(value: string): string | undefined {
  const name = value.trim();

  if (!name) return 'Please enter your organization name.';
  if (name.length < 2) return 'That name looks too short.';
  if (name.length > ORGANIZATION_NAME_MAX_LENGTH) {
    return `An organization name can be at most ${ORGANIZATION_NAME_MAX_LENGTH} characters.`;
  }
  // Same rule as a person's name: at least one real letter.
  if (!/[A-Za-z]/.test(name) && !/[^\x00-\x7F]/.test(name)) {
    return 'An organization name must contain at least one letter.';
  }

  return undefined;
}

export function validateRegistrationId(value: string): string | undefined {
  const id = value.trim();

  if (!id) return 'Registration / Tax ID is required.';
  if (id.length < 4 || id.length > 40) {
    return 'Enter between 4 and 40 characters.';
  }
  if (!REGISTRATION_ID_PATTERN.test(id)) {
    return 'Use letters and numbers, with - or / as separators.';
  }

  return undefined;
}

/** Validates every organization field. `{}` means the form is valid. */
export function validateOrgSignup(
  values: OrgSignupValues
): OrgSignupErrors {
  const errors: OrgSignupErrors = {};

  if (!values.organizationType) {
    errors.organizationType = 'Please choose who you are.';
  }

  const organizationName = validateOrganizationName(values.organizationName);
  if (organizationName) errors.organizationName = organizationName;

  const registrationId = validateRegistrationId(values.registrationId);
  if (registrationId) errors.registrationId = registrationId;

  const adminContact = validateFullName(values.adminContact);
  if (adminContact) errors.adminContact = adminContact;

  const domainEmail = validateEmail(values.domainEmail);
  if (domainEmail) errors.domainEmail = domainEmail;

  const mobile = validateMobile(values.mobile);
  if (mobile) errors.mobile = mobile;

  const password = validatePassword(values.password);
  if (password) errors.password = password;

  const confirmPassword = validateConfirmPassword(
    values.password,
    values.confirmPassword
  );
  if (confirmPassword) errors.confirmPassword = confirmPassword;

  const terms = validateTerms(values.terms);
  if (terms) errors.terms = terms;

  return errors;
}

const SUBTITLE_BY_TYPE: Record<OrganizationType, string> = {
  university:
    'Register your institution, publish opportunities and build your Student Directory.',
  company_startup:
    'Post jobs, problem statements and hackathons to India innovator network.',
  incubator:
    'Support your cohort with events, resources and ecosystem activity.',
};

export default function OrganizationSignupForm({
  onSubmit,
  termsHref = '/terms',
}: OrganizationSignupFormProps) {
  const [values, setValues] = useState<OrgSignupValues>({
    organizationType: '',
    organizationName: '',
    registrationId: '',
    adminContact: '',
    domainEmail: '',
    mobile: '',
    password: '',
    confirmPassword: '',
    terms: false,
  });
  const [touched, setTouched] = useState<
    Partial<Record<OrgSignupField, boolean>>
  >({});
  const [showErrors, setShowErrors] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const validation = validateOrgSignup(values);
  const canSubmit = !hasErrors(validation) && !submitting;

  /** Same rule as the individual track: reveal on blur, or after a failed submit. */
  function fieldError(field: OrgSignupField): string | undefined {
    if (showErrors || touched[field]) return validation[field];
    return undefined;
  }

  function set<Field extends OrgSignupField>(
    field: Field,
    value: OrgSignupValues[Field]
  ) {
    setValues((previous) => ({ ...previous, [field]: value }));
    setFormError(null);
  }

  function touch(field: OrgSignupField) {
    setTouched((previous) => ({ ...previous, [field]: true }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    const result = validateOrgSignup(values);
    if (hasErrors(result)) {
      setTouched({
        organizationType: true,
        organizationName: true,
        registrationId: true,
        adminContact: true,
        domainEmail: true,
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

  const subtitle = values.organizationType
    ? SUBTITLE_BY_TYPE[values.organizationType]
    : 'Register your organization and get your team onto the platform.';

  return (
    <form
      noValidate
      aria-busy={submitting}
      className="space-y-5"
      onSubmit={handleSubmit}
    >
      <p className="text-sm leading-relaxed text-slate-500">{subtitle}</p>

      <WhoYouAreSelector
        value={values.organizationType}
        error={fieldError('organizationType')}
        required
        onChange={(value) => set('organizationType', value)}
      />

      <Field
        id="org-name"
        label="Organization Name"
        type="text"
        autoComplete="organization"
        placeholder="e.g. Indian Institute of Technology Bombay"
        value={values.organizationName}
        error={fieldError('organizationName')}
        required
        maxLength={ORGANIZATION_NAME_MAX_LENGTH}
        onChange={(value) => set('organizationName', value)}
        onBlur={() => touch('organizationName')}
      />

      <Field
        id="org-registration-id"
        label="Registration / Tax ID"
        type="text"
        autoComplete="off"
        placeholder="CIN / GSTIN / UPI / registration no."
        helper="The identifier on your registration certificate."
        value={values.registrationId}
        error={fieldError('registrationId')}
        required
        maxLength={40}
        onChange={(value) => set('registrationId', value)}
        onBlur={() => touch('registrationId')}
      />

      <Field
        id="org-admin-contact"
        label="Admin Contact"
        type="text"
        autoComplete="name"
        placeholder="Full name of the account administrator"
        helper="This person becomes the organization admin on IIHUB."
        value={values.adminContact}
        error={fieldError('adminContact')}
        required
        maxLength={FULL_NAME_MAX_LENGTH}
        onChange={(value) => set('adminContact', value)}
        onBlur={() => touch('adminContact')}
      />

      <Field
        id="org-domain-email"
        label="Domain Email"
        type="email"
        autoComplete="email"
        placeholder="admin@yourorganization.ac.in"
        helper="Your official domain address. We send the OTP here."
        value={values.domainEmail}
        error={fieldError('domainEmail')}
        required
        onChange={(value) => set('domainEmail', value)}
        onBlur={() => touch('domainEmail')}
      />

      <Field
        id="org-mobile"
        label="Mobile Number"
        type="tel"
        autoComplete="tel"
        inputMode="numeric"
        placeholder="Enter 10-digit mobile number"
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
          id="org-password"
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
        id="org-confirm-password"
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
            aria-describedby={
              fieldError('terms') ? 'org-terms-error' : undefined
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
            {' '}and confirm I am authorized to register this organization.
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
        disabled={!canSubmit}
        className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white shadow-sm shadow-indigo-500/30 transition-all hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-indigo-400 disabled:shadow-none"
      >
        {submitting ? (
          <>
            <Spinner />
            Creating organization account...
          </>
        ) : (
          'Create Organization Account'
        )}
      </button>
    </form>
  );
}
