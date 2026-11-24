'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { Field } from './AuthField';
import OtpInput from './OtpInput';
import SignupShell from './SignupShell';
import BackButton from '@/shared/ui/BackButton';
import { forgotPassword } from '@/features/identity/api/auth';
import {
  OTP_LENGTH,
  RECOVERY_CONFIRMATION_MESSAGE,
  sanitizeRecoveryError,
  validateIdentifier,
  validateOtp,
} from '@shared/validation/auth';

export interface ForgotPasswordFormProps {
  /** Where "Remember your password?" goes. */
  loginHref?: string;
  /** Where a verified code hands over to the password fields. */
  resetHref?: string;
  /** Fills the box, for a link that already knows the account (My account). */
  initialIdentifier?: string;
  /** Opens on the code step, when the code was already asked for. */
  startAtCode?: boolean;
}

const REQUEST_SUBTITLE =
  'Enter the email address or username on your account and we will send a verification code.';

const CODE_SUBTITLE = 'Enter the 6-digit code we sent you.';

/** Spinner used by both the request and the verify button. */
function Spinner() {
  return (
    <svg
      aria-hidden="true"
      className="h-3.5 w-3.5 animate-spin"
      viewBox="0 0 24 24"
      fill="none"
    >
      <circle
        className="opacity-25"
        cx="12"
        cy="12"
        r="10"
        stroke="currentColor"
        strokeWidth="4"
      />
      <path
        className="opacity-75"
        d="M4 12a8 8 0 0 1 8-8V4a8 8 0 0 0-8 8z"
        fill="currentColor"
      />
    </svg>
  );
}

/**
 * Password recovery request + code entry (M2-4-09).
 *
 * SECURITY: the response must not reveal whether an account exists. The
 * screen therefore shows `RECOVERY_CONFIRMATION_MESSAGE` for every HTTP
 * outcome - known identifier, unknown identifier, malformed identifier and
 * rate-limited all produce the identical sentence. `sanitizeRecoveryError`
 * owns that rule and is unit-tested, so the form cannot accidentally start
 * branching on the status.
 *
 * The code is collected HERE rather than on its own page, so the whole
 * "which account, then which code" half of the recovery lives on one screen.
 * "Verify Code" hands the (still unspent) code to `/reset-password` in the
 * query string, where the backend verifies it in the same transaction that
 * changes the password - the code stays single-use and can never be spent
 * twice.
 */
export default function ForgotPasswordForm({
  loginHref = '/login',
  resetHref = '/reset-password',
  initialIdentifier = '',
  startAtCode = false,
}: ForgotPasswordFormProps) {
  const router = useRouter();

  const [identifier, setIdentifier] = useState(initialIdentifier);
  const [touched, setTouched] = useState(false);
  const [requesting, setRequesting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  /** Once a code has been asked for, the same card collects it. */
  const [requested, setRequested] = useState(startAtCode && initialIdentifier !== '');

  const [code, setCode] = useState('');
  const [codeTouched, setCodeTouched] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const identifierError = touched ? validateIdentifier(identifier) : undefined;
  const codeError = codeTouched ? validateOtp(code) : undefined;

  /** Requests a code. Identical message and behaviour for every outcome. */
  async function requestCode(): Promise<boolean> {
    setRequesting(true);
    setFormError(null);
    try {
      await forgotPassword({ identifier: identifier.trim() });
      setMessage(RECOVERY_CONFIRMATION_MESSAGE);
      return true;
    } catch (failure) {
      // Deliberately the same sentence for "account not found".
      setMessage(sanitizeRecoveryError(failure));
      return false;
    } finally {
      // Set for both branches: the person is told to look for a code either
      // way, and only a dead connection stops the flow.
      setRequested(true);
      setRequesting(false);
    }
  }

  async function handleRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const error = validateIdentifier(identifier);
    if (error) {
      setTouched(true);
      return;
    }

    setCode('');
    setCodeTouched(false);
    await requestCode();
  }

  /** Sends another code for the same identifier, without leaving the card. */
  async function handleResend() {
    setCode('');
    setCodeTouched(false);
    await requestCode();
  }

  function handleUseDifferent() {
    setRequested(false);
    setFormError(null);
    setMessage(null);
    setCode('');
    setCodeTouched(false);
  }

  function handleVerify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    const error = validateOtp(code);
    if (error) {
      setCodeTouched(true);
      return;
    }

    // The code is handed over unspent: `/reset-password` verifies it in the
    // same transaction that sets the new password.
    router.push(
      `${resetHref}${resetHref.includes('?') ? '&' : '?'}identifier=${encodeURIComponent(identifier.trim())}&code=${encodeURIComponent(code)}`
    );
  }

  const codeComplete = code.length === OTP_LENGTH;

  return (
    <SignupShell
      footerPrompt="Remember your password?"
      footerLinkLabel="Sign in"
      footerLinkHref={loginHref}
    >
      <div className="mb-2">
        <BackButton fallback={loginHref || "/login"} />
      </div>
      <div className="mb-4 flex flex-col items-center text-center">
        {/* Animated artwork; shrinks on short screens so the card never scrolls. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/forgot-password.svg"
          alt=""
          aria-hidden="true"
          className={`mb-2 w-auto ${
            requested
              ? "h-20"
              : "h-52 [@media(max-height:680px)]:h-36 [@media(max-height:600px)]:h-24"
          }`}
        />
        <h1 className="font-heading text-xl font-extrabold tracking-tight text-slate-900">
          Forgot your password?
        </h1>
        <p className="mt-0.5 text-sm text-slate-500">
          {requested ? CODE_SUBTITLE : REQUEST_SUBTITLE}
        </p>
      </div>

      {requested ? (
        <form
          noValidate
          aria-busy={requesting}
          className="space-y-4"
          onSubmit={handleVerify}
        >
          {/* role="status" rather than "alert": this is expected news, not a
              failure, so screen readers announce it without interrupting. */}
          <p
            role="status"
            className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm font-medium text-emerald-800"
          >
            {message}
          </p>

          <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-sm text-slate-600 [@media(max-height:820px)]:hidden">
            <p>
              Codes are valid for{' '}
              <span className="font-semibold text-slate-800">10 minutes</span>.
              Check your spam folder if it has not arrived.
            </p>
          </div>

          <OtpInput
            value={code}
            invalid={Boolean(codeError)}
            describedBy="forgot-code-error"
            onChange={(value) => {
              setCode(value);
              setFormError(null);
            }}
          />

          {codeError ? (
            <p
              id="forgot-code-error"
              className="text-center text-xs font-medium text-rose-600"
            >
              {codeError}
            </p>
          ) : null}

          {formError ? (
            <p
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm font-medium text-rose-700"
            >
              {formError}
            </p>
          ) : null}

          <button
            type="submit"
            disabled={requesting}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand-navy px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-brand-navy/25 transition-all hover:-translate-y-px hover:bg-brand-ink focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-orange/40 active:translate-y-0 active:scale-[0.99] disabled:translate-y-0 disabled:cursor-not-allowed disabled:bg-brand-navy/50 disabled:shadow-none"
          >
            {requesting ? (
              <>
                <Spinner />
                Sending...
              </>
            ) : (
              'Verify Code'
            )}
          </button>

          <div className="flex flex-col items-center gap-2 text-xs">
            <button
              type="button"
              onClick={handleResend}
              disabled={requesting}
              className="font-semibold text-orange-700 hover:text-orange-800 hover:underline disabled:cursor-not-allowed disabled:opacity-50"
            >
              Request another code
            </button>

            <button
              type="button"
              onClick={handleUseDifferent}
              disabled={requesting}
              className="text-slate-500 hover:text-slate-700 hover:underline disabled:cursor-not-allowed disabled:opacity-50"
            >
              Use a different email or username
            </button>

            <Link href={loginHref} className="text-slate-500 hover:text-slate-700 hover:underline">
              Back to sign in
            </Link>
          </div>

          {/* Keeps a keyboard/paste shortcut honest: the button is disabled
              until six digits are in, so an incomplete code cannot be sent. */}
          {codeComplete ? null : (
            <p className="text-center text-xs text-muted">
              Enter all six digits to continue.
            </p>
          )}
        </form>
      ) : (
        <form
          noValidate
          aria-busy={requesting}
          className="space-y-4"
          onSubmit={handleRequest}
        >
          <Field
            id="forgot-identifier"
            label="Email or Username"
            type="text"
            autoComplete="username"
            placeholder="Enter your email or username"
            value={identifier}
            error={identifierError}
            required
            onChange={(value) => {
              setIdentifier(value);
              setTouched(true);
            }}
          />

          <button
            type="submit"
            disabled={requesting}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand-navy px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-brand-navy/25 transition-all hover:-translate-y-px hover:bg-brand-ink focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-orange/40 active:translate-y-0 active:scale-[0.99] disabled:translate-y-0 disabled:cursor-not-allowed disabled:bg-brand-navy/50 disabled:shadow-none"
          >
            {requesting ? (
              <>
                <Spinner />
                Sending...
              </>
            ) : (
              'Send verification code'
            )}
          </button>

          <p className="text-center text-xs text-slate-500">
            No longer have access to this account? Contact your organisation
            administrator.
          </p>
        </form>
      )}
    </SignupShell>
  );
}

/**
 * The /forgot-password page body. Reads `?portal=org` (set by the organisation
 * sign-in) so that "Sign in" and the reset hand-over lead back to the
 * organisation door, and `?identifier=` / `?step=code` (set by My account)
 * so a person who already asked for a code lands on the code step.
 */
export function ForgotPasswordScreen() {
  const params = useSearchParams();
  const org = params.get('portal') === 'org';
  const identifier = params.get('identifier')?.trim() ?? '';

  return (
    <ForgotPasswordForm
      loginHref={org ? '/org/login' : '/login'}
      resetHref={org ? '/reset-password?portal=org' : '/reset-password'}
      initialIdentifier={identifier}
      startAtCode={params.get('step') === 'code'}
    />
  );
}
