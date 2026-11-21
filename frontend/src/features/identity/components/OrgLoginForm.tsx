'use client';

import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { Field, Spinner } from './AuthField';
import {
  hasOrgErrors,
  sanitizeOrgLoginError,
  validateOrgLogin,
  type OrgLoginFailure,
} from '@/shared/validation/org';

/** The one thing "Remember me" keeps: the sign-in email, on this browser only. Never the password. */
const REMEMBERED_KEY = 'i2hub.orgLogin.identifier';

function readRemembered(): string {
  try {
    return window.localStorage.getItem(REMEMBERED_KEY) ?? '';
  } catch {
    return '';
  }
}

function writeRemembered(value: string | null) {
  try {
    if (value) window.localStorage.setItem(REMEMBERED_KEY, value);
    else window.localStorage.removeItem(REMEMBERED_KEY);
  } catch {
    // Storage blocked: the sign-in itself is unaffected.
  }
}

export interface OrgLoginFormProps {
  /** Called once the form is valid. The page owns the API call and redirect. */
  onSubmit: (identifier: string, password: string) => Promise<void>;
  /** Where `Forgot Password?` goes. Recovery is account-level, not per portal. */
  forgotPasswordHref?: string;
  /** Where the wrong-portal guidance sends individual members. */
  memberLoginHref?: string;
}

/**
 * Organisation sign-in (M2-4-12).
 *
 * Laid out exactly like the member sign-in (`LoginView`): the same field
 * group, the "Forgot Password?" row, the navy primary button
 * that stays disabled until the form is valid, and per-field errors that
 * appear once a field has been left. Only what is genuinely different stays
 * different: no Google button (organisations use email only), and the
 * WRONG-PORTAL guard below.
 *
 * THE WRONG-PORTAL GUARD is this screen's reason to differ. An individual who
 * lands here must be told they are on the wrong portal and shown the way to
 * `/login` - not handed "invalid password" for a password that was never
 * wrong. The decision cannot be made in the browser: only the backend knows
 * whether a credential belongs to a member or an organisation account, so the
 * form keys off `403` (docs/api/backend-changes.md).
 */
export default function OrgLoginForm({
  onSubmit,
  forgotPasswordHref = '/forgot-password?portal=org',
  memberLoginHref = '/login',
}: OrgLoginFormProps) {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [touched, setTouched] = useState({ identifier: false, password: false });
  const [showErrors, setShowErrors] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [failure, setFailure] = useState<OrgLoginFailure | null>(null);

  // A remembered email is filled in on arrival, with the box already ticked.
  useEffect(() => {
    const saved = readRemembered();
    if (saved) {
      setIdentifier(saved);
      setRememberMe(true);
    }
  }, []);

  const errors = validateOrgLogin({ identifier, password });
  const canSubmit = !hasOrgErrors(errors) && !submitting;

  /** Errors show once a field has been left, or after a failed submit. */
  function fieldError(field: 'identifier' | 'password'): string | undefined {
    if (showErrors || touched[field]) return errors[field];
    return undefined;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFailure(null);

    if (hasOrgErrors(errors)) {
      setTouched({ identifier: true, password: true });
      setShowErrors(true);
      return;
    }
    setShowErrors(false);

    setSubmitting(true);
    try {
      await onSubmit(identifier.trim(), password);
      writeRemembered(rememberMe ? identifier.trim() : null);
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
    <form
      noValidate
      aria-busy={submitting}
      className="space-y-5"
      onSubmit={handleSubmit}
    >
      <div className="space-y-4">
        <Field
          id="org-login-identifier"
          label="Official Email or Username"
          type="text"
          autoComplete="username"
          placeholder="priya@acmeinnovations.in"
          value={identifier}
          error={fieldError('identifier')}
          required
          onChange={(value) => {
            setIdentifier(value);
            setFailure(null);
            setTouched((prev) => ({ ...prev, identifier: true }));
          }}
        />
        <Field
          id="org-login-password"
          label="Password"
          type="password"
          autoComplete="current-password"
          placeholder="Enter your password"
          value={password}
          reveal={{ shown: showPassword, onToggle: () => setShowPassword((v) => !v) }}
          error={fieldError('password')}
          required
          onChange={(value) => {
            setPassword(value);
            setFailure(null);
            setTouched((prev) => ({ ...prev, password: true }));
          }}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <label
          htmlFor="org-login-remember"
          className="flex cursor-pointer items-center gap-2 text-sm font-medium text-slate-600"
        >
          <input
            id="org-login-remember"
            name="remember"
            type="checkbox"
            checked={rememberMe}
            onChange={(event) => setRememberMe(event.target.checked)}
            className="h-4 w-4 cursor-pointer rounded border-slate-300 text-brand-navy focus:ring-brand-orange focus:ring-offset-1"
          />
          Remember me
        </label>
        <Link
          href={forgotPasswordHref}
          className="rounded text-sm font-semibold text-brand-navy underline-offset-4 transition-colors hover:text-brand-orange hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange focus-visible:ring-offset-2"
        >
          Forgot Password?
        </Link>
      </div>

      {failure ? (
        wrongPortal ? (
          /* role="alert" rather than "status": the person is in the wrong
             place and needs to act, so it is announced immediately. */
          <div
            role="alert"
            className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3"
          >
            <p className="text-sm font-medium text-amber-900">{failure.message}</p>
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
            className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700"
          >
            {failure.message}
          </p>
        )
      ) : null}

      <button
        type="submit"
        disabled={!canSubmit}
        className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand-navy px-4 py-3.5 text-sm font-semibold text-white shadow-lg shadow-brand-navy/25 transition-all duration-150 hover:-translate-y-px hover:bg-brand-ink hover:shadow-xl hover:shadow-brand-navy/30 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-orange/40 active:translate-y-0 active:scale-[0.99] disabled:translate-y-0 disabled:cursor-not-allowed disabled:bg-brand-navy/50 disabled:shadow-none"
      >
        {submitting ? (
          <>
            <Spinner />
            Signing in...
          </>
        ) : (
          'Sign In'
        )}
      </button>
    </form>
  );
}
