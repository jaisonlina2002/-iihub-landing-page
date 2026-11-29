'use client';

import { useRouter } from 'next/navigation';
import LoginView, { type LoginValues } from './LoginView';
import { loginUser } from '@/features/identity/api/auth';
import { resolvePostAuthPath } from '@shared/validation/auth';

export interface LoginFormProps {
  /** Renders the `Session Expired` banner above the form. */
  sessionExpired?: boolean;
  /** With sessionExpired: the session was ended from another device, so the banner says so. */
  signedOutElsewhere?: boolean;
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
  signedOutElsewhere = false,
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

    // Two-step sign-in: the server first checks the password (a wrong one
    // throws here and LoginView shows the error), then sends a 6-digit code
    // to the account's email. The OTP screen creates the session.
    const result = await loginUser({
      identifier: values.identifier,
      password: values.password,
      ...(values.rememberMe ? { rememberMe: true } : {}),
    });

    // A browser that passed the code before and was remembered (30 days)
    // is signed in by the password alone: the server has already set the
    // session cookies, so there is no code screen to visit.
    if (result.trustedDevice === true) {
      router.replace(resolvePostAuthPath(callbackUrl, '/feed'));
      return;
    }

    // The code is stored under the account's email, never under whatever was
    // typed, so a username sign-in must carry the email returned by the
    // server to the code screen - /otp looks the code up by that identifier.
    const account = result.user as { email?: unknown } | undefined;
    const codeIdentifier =
      typeof account?.email === 'string' && account.email
        ? account.email
        : values.identifier;

    // The OTP screen finalises the round-trip. `from=login` tells it to send
    // the person into the app (never /welcome or /profile-setup, which are
    // sign-up-only screens) after the code is accepted; the callback they
    // were originally heading for travels along, validated at that step.
    // `remember=1` carries the ticked box to the code screen, which sends it
    // with the code so the server can remember this browser.
    const remember = values.rememberMe ? '&remember=1' : '';
    const target = `/otp?identifier=${encodeURIComponent(codeIdentifier)}&from=login${remember}`;
    router.push(callbackUrl ? `${target}&cb=${encodeURIComponent(callbackUrl)}` : target);
  }

  return (
    <LoginView
      onSubmit={handleSubmit}
      sessionExpired={sessionExpired}
      signedOutElsewhere={signedOutElsewhere}
      verified={verified}
      pendingApproval={pendingApproval}
      signupHref={signupHref}
      forgotPasswordHref={forgotPasswordHref}
      googleNotice={googleNotice}
    />
  );
}
