'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { Field, Spinner } from './AuthField';
import {
  sanitizeOrgLoginError,
  validateOrgLogin,
  type OrgLoginFailure,
} from '@/lib/validation/org';

export interface OrgLoginFormProps {
  /** Called once the form is valid. The page owns the API call and redirect. */
  onSubmit: (identifier: string, password: string) => Promise<void>;
  signupHref?: string;
  /**
   * Where "Forgot password?" goes. Recovery is account-level, so an
   * organisation admin walks the same two pages as everyone else.
   */
  forgotPasswordHref?: string;
  /** Where the wrong-portal guidance sends individual members. */
  memberLoginHref?: string;
}

const EMPTY_VALUES = { identifier: '', password: '' };

/**
 * Organisation sign-in (M2-4-12).
 *
 * Wrong-portal guard: a 403 from the backend is shown as guidance pointing
 * to the member sign-in, not as a credential error.
 */
export default function OrgLoginForm({
  onSubmit,
  forgotPasswordHref = '/forgot-password',
  memberLoginHref = '/login',
}: OrgLoginFormProps) {
  const [values, setValues] = useState(EMPTY_VALUES);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [submitting, setSubmitting] = useState(false);
  const [failure, setFailure] = useState<OrgLoginFailure | null>(null);
  const [showPassword, setShowPassword] = useState(false);

  const errors = validateOrgLogin(values);

  function fieldError(key: keyof typeof EMPTY_VALUES): string | undefined {
    return touched[key] ? errors[key] : undefined;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFailure(null);

    if (Object.keys(errors).length > 0) {
      setTouched({ identifier: true, password: true });
      return;
    }

    setSubmitting(true);
    try {
      await onSubmit(values.identifier.trim(), values.password);
    } catch (error) {
      setFailure(sanitizeOrgLoginError(error));
    } finally {
      setSubmitting(false);
    }
  }

  const wrongPortal = failure?.kind === 'wrong-portal';

  return (
    <form noValidate aria-busy={submitting} className="space-y-5" onSubmit={handleSubmit}>
      {failure ? (
        wrongPortal ? (
          <div
            role="alert"
            className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3"
          >
            <p className="text-sm font-medium text-amber-900">{failure.message}</p>

            <Link
              href={memberLoginHref}
              className="inline-flex w-full items-center justify-center rounded-xl border border-amber-300 bg-white px-4 py-2.5 text-sm font-semibold text-amber-900 transition-colors hover:bg-amber-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2"
            >
              Go to member sign in
            </Link>
          </div>
        ) : (
          <p
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700"
          >
            {failure.message}
          </p>
        )
      ) : null}

      <div className="space-y-4">
        <Field
          id="org-login-identifier"
          label="Official Email or Username"
          type="text"
          value={values.identifier}
          placeholder="Enter your email or username"
          autoComplete="username"
          error={fieldError('identifier')}
          required
          onChange={(value) => {
            setValues((current) => ({ ...current, identifier: value }));
            setFailure(null);
          }}
          onBlur={() => setTouched((current) => ({ ...current, identifier: true }))}
        />

        <Field
          id="org-login-password"
          label="Password"
          type="password"
          value={values.password}
          placeholder="Enter your password"
          autoComplete="current-password"
          error={fieldError('password')}
          required
          reveal={{
            shown: showPassword,
            onToggle: () => setShowPassword((shown) => !shown),
          }}
          onChange={(value) => {
            setValues((current) => ({ ...current, password: value }));
            setFailure(null);
          }}
          onBlur={() => setTouched((current) => ({ ...current, password: true }))}
        />

        <div className="flex justify-end">
          <Link
            href={forgotPasswordHref}
            className="text-sm font-medium text-brand-navy transition-colors hover:text-brand-orange hover:underline"
          >
            Forgot password?
          </Link>
        </div>
      </div>

      <button
        type="submit"
        disabled={submitting}
        className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand-navy px-4 py-3.5 text-sm font-semibold text-white shadow-lg shadow-brand-navy/25 transition-all duration-150 hover:-translate-y-px hover:bg-brand-ink hover:shadow-xl hover:shadow-brand-navy/30 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-orange/40 active:translate-y-0 active:scale-[0.99] disabled:translate-y-0 disabled:cursor-not-allowed disabled:bg-brand-navy/50 disabled:shadow-none"
      >
        {submitting ? (
          <>
            <Spinner />
            Signing in...
          </>
        ) : (
          'Sign in as organisation'
        )}
      </button>
    </form>
  );
}