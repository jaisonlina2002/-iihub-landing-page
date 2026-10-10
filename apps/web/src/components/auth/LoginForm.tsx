'use client';

import LoginView, { type LoginValues } from './LoginView';
import { loginUser } from '@/lib/api/auth';
import { goToPrototypeDashboard } from '@/lib/post-auth';

export interface LoginFormProps {
  /** Renders the `Session Expired` banner above the form. */
  sessionExpired?: boolean;
  /** Renders the `Account verified` success banner above the form. */
  verified?: boolean;
  /** Renders the `pending approval` notice above the form (OTP screen sets it). */
  pendingApproval?: boolean;
  /** Where `Forgot Password?` goes. */
  forgotPasswordHref?: string;
  /** Where `Create an account` goes. */
  signupHref?: string;
}

/**
 * The single sign-in form shared by both account types.
 *
 * Per the requirement, `/login` does not branch on individual vs.
 * organization - every account signs in with the same email + password, so
 * this component holds exactly one path: submit, then land on the prototype
 * dashboard.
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
}: LoginFormProps) {
  async function handleSubmit(values: LoginValues) {
    // LoginView already validated the email + password shape.
    await loginUser({
      email: values.email,
      password: values.password,
    });

    // Tokens were set as httpOnly cookies by the API - nothing to persist
    // in JS; the browser attaches them to every subsequent API call.
    //
    // Requirement 4: post-authentication goes to the prototype dashboard for
    // Individual and Organization accounts alike.
    goToPrototypeDashboard();
  }

  return (
    <LoginView
      onSubmit={handleSubmit}
      sessionExpired={sessionExpired}
      verified={verified}
      pendingApproval={pendingApproval}
      signupHref={signupHref}
      forgotPasswordHref={forgotPasswordHref}
    />
  );
}
