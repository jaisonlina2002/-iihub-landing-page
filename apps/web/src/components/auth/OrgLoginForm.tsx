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
  /** Where "Not registered yet?" goes. */
  signupHref?: string;
  /** Where the wrong-portal guidance sends individual members. */
  memberLoginHref?: string;
}

const EMPTY_VALUES = { identifier: '', password: '' };

/**
 * Organisation sign-in (M2-4-12).
 *
 * THE WRONG-PORTAL GUARD is this screen's reason to differ from the member
 * sign-in. An individual who lands here must be told they are on the wrong
 * portal and shown the way to `/login` - not handed "invalid password" for a
 * password that was never wrong. That is the difference between a person
 * clicking one link and a person retyping a password five times, giving up,
 * and filing a ticket.
 *
 * The decision cannot be made in the browser: only the backend knows whether
 * a credential belongs to a member or an organisation account. So the form
 * keys off `403`, which is the contract in docs/backend-changes.md §5.1.
 */
export default function OrgLoginForm({
  onSubmit,
  signupHref = '/org/signup',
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
      // 403 -> wrong portal, 423/429 -> locked, otherwise one identical
      // credential message so the screen cannot confirm which addresses
      // are registered.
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
          /* role="alert" rather than "status": the person is in the wrong
             place and needs to act, so it is announced immediately. */
          <div
            role="alert"
            className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3"
          >
            <p className="text-sm font-medium text-amber-900">
              {failure.message}
            </p>

            <Link
              href={memberLoginHref}
              className="inline-flex w-full items-center justify-center rounded-xl border border-amber-300 bg-white px-4 py-2.5 text-sm font-semibold text-amber-900 transition-colors hover:bg-amber-100 focus:outline-none focus:ring-2 focus:ring-amber-500 focus:ring-offset-2"
            >
              Go to member sign in
            </Link>
          </div>
        ) : (
          <p
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm font-medium text-rose-700"
          >
            {failure.message}
          </p>
        )
      ) : null}

      <Field
        id="org-login-identifier"
        label="Official Email or Username"
        type="text"
        value={values.identifier}
        placeholder="priya@acmeinnovations.in"
        autoComplete="username"
        error={fieldError('identifier')}
        required
        onChange={(value) => setValues((current) => ({ ...current, identifier: value }))}
        onBlur={() => setTouched((current) => ({ ...current, identifier: true }))}
      />

      <Field
        id="org-login-password"
        label="Password"
        type="password"
        value={values.password}
        placeholder="Your password"
        autoComplete="current-password"
        error={fieldError('password')}
        required
        reveal={{
          shown: showPassword,
          onToggle: () => setShowPassword((shown) => !shown),
        }}
        onChange={(value) => setValues((current) => ({ ...current, password: value }))}
        onBlur={() => setTouched((current) => ({ ...current, password: true }))}
      />

      <button
        type="submit"
        disabled={submitting}
        className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white shadow-sm shadow-indigo-500/30 transition-all hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-indigo-400 disabled:shadow-none"
      >
        {submitting ? (
          <>
            <Spinner />
            Signing in…
          </>
        ) : (
          'Sign in as organisation'
        )}
      </button>

      <p className="text-center text-xs text-slate-500">
        Not registered yet?{' '}
        <Link
          href={signupHref}
          className="font-semibold text-indigo-600 hover:text-indigo-700 hover:underline"
        >
          Register your organisation
        </Link>
      </p>
    </form>
  );
}
