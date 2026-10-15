'use client';

import { useRouter } from 'next/navigation';
import LoginView, { type LoginValues } from './LoginView';
import { loginUser } from '@/lib/api/auth';
import { resolvePostAuthPath } from '@/lib/validation/auth';

export interface LoginFormProps {
  /** Renders the `Session Expired` banner above the form. */
  sessionExpired?: boolean;
  /** Renders the `Account verified` success banner above the form. */
  verified?: boolean;
  /**
   * Renders the `pending approval` notice. The OTP screen sets it by
   * redirecting `*_admin` accounts to `/login?pending_approval=1`, because
   * the backend will not let them sign in until an administrator approves.
   */
  pendingApproval?: boolean;
  /** Where `Forgot Password?` goes. */
  forgotPasswordHref?: string;
  /** Where `Create an account` goes. */
  signupHref?: string;
  /**
   * The page the user was heading for before they were sent to sign in.
   *
   * Passed straight from `?callbackUrl=`, and therefore attacker-controlled
   * until proven otherwise. `resolvePostAuthPath` accepts it only when it is
   * a path inside this app, so a link like
   * `/login?callbackUrl=https://evil.example` cannot turn a successful
   * sign-in into a redirect to a phishing page.
   */
  callbackUrl?: string | null;
  /** Set when the user arrived from an aborted Google round-trip. */
  googleNotice?: 'cancelled' | 'failed' | null;
}

/**
 * The single sign-in form.
 *
 * `/login` does not branch on individual vs. organization — every account
 * signs in with the same identifier + password, so this component holds
 * exactly one path: submit, then go wherever the user was originally headed.
 *
 * `LoginView` keeps owning the markup and field validation; this wrapper owns
 * the API call and the post-authentication redirect.
 */
export default function LoginForm({
  sessionExpired = false,
  verified = false,
  pendingApproval = false,
  forgotPasswordHref,
  signupHref,
  callbackUrl = null,
  googleNotice = null,
}: LoginFormProps) {
  const router = useRouter();

  async function handleSubmit(values: LoginValues) {
    // LoginView already validated the identifier + password shape.

    // BACKEND GAP (see docs/backend-changes.md §1): the login DTO still
    // names its field `email`, so a username is sent in that slot for now
    // and the server answers 401 for one. Shipping the field under its real
    // name keeps the request legal the moment the server learns to look
    // users up by username as well — no frontend change will be needed then.
    await loginUser({
      email: values.identifier,
      password: values.password,
    });

    // Tokens were set as httpOnly cookies by the API — nothing to persist
    // in JS; the browser attaches them to every subsequent API call.
    //
    // M2-4-09: return the user to where they were heading. Falls back to
    // `/welcome` when there is no callbackUrl, or when the one supplied is
    // not a path inside this app.
    router.push(resolvePostAuthPath(callbackUrl));
  }

  return (
    <LoginView
      onSubmit={handleSubmit}
      sessionExpired={sessionExpired}
      verified={verified}
      pendingApproval={pendingApproval}
      signupHref={signupHref}
      forgotPasswordHref={forgotPasswordHref}
      googleNotice={googleNotice}
    />
  );
}
