'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import OtpView from '@/features/identity/components/OtpView';
import { useOtpTimer } from '@/features/identity/useOtpTimer';
import { resendOtp, verifyOtp } from '@/features/identity/api/auth';
import { resolvePostAuthPath } from '@shared/validation/auth';
import { AuthScreenSkeleton } from '@/shared/layout/PageSkeletons';
import { useSignedInRedirect } from '@/shared/session/useSignedInRedirect';
import { displayMessage } from '@shared/api/user-message';

function OtpScreen() {
  const { checking } = useSignedInRedirect();
  const searchParams = useSearchParams();

  const identifier = searchParams.get('identifier') ?? '';
  // Organisations and institutes come here from /org/signup and finish on
  // their own page; a returning member signs in with `from=login` and goes
  // straight into the app; everyone else (sign-up) carries on to the
  // welcome screen.
  const isOrg = searchParams.get('kind') === 'org';
  const isLogin = searchParams.get('from') === 'login';
  // Where the member was heading before sign-in, validated before use.
  const callbackUrl = searchParams.get('cb');
  // Set by the sign-in form when "Remember this device" was ticked.
  const rememberDevice = isLogin && searchParams.get('remember') === '1';
  const sendFailed = searchParams.get('resend') === '1';

  const [verifying, setVerifying] = useState(false);
  const [resending, setResending] = useState(false);
  const [resendError, setResendError] = useState<string | null>(
    sendFailed ? 'We could not send your code. Tap Resend to get a new one.' : null
  );

  // Declared before the handlers below so they can close over it.
  const otp = useOtpTimer();
  const router = useRouter();

  if (checking) {
    return <AuthScreenSkeleton />;
  }

  async function submitCode(code: string) {
    if (!identifier) {
      setResendError(
        isLogin
          ? 'We could not tell which account this code is for. Please sign in again.'
          : 'We could not tell which account this code is for. Please sign up again.'
      );
      return;
    }

    setVerifying(true);
    try {
      const result = await verifyOtp({
        identifier,
        otp: code,
        ...(rememberDevice ? { rememberMe: true } : {}),
      });

      // An *_admin account is verified but NOT signed in: the backend rejects
      // sign-in for every non-active account state. Sending it to /welcome
      // would strand it behind a guard it can never clear, so it is routed to
      // the login notice that says an administrator must approve it first.
      const accountState =
        typeof result.accountState === 'string' ? result.accountState : '';

      // An organisation or institute admin who has proved the work-email domain
      // is approved and signed in: the verified screen, which leads into
      // the profile steps (and on to the feed).
      if (isOrg) {
        router.replace(accountState === 'active' ? '/org/welcome' : '/org/login');
        return;
      }

      if (accountState === 'pending_approval') {
        router.replace('/login?pending_approval=1');
        return;
      }

      if (isLogin) {
        // A returning member: the OTP screen gives them the app, never the
        // sign-up-only welcome/profile screens. The callback they were
        // heading for wins when it is a safe internal path.
        router.replace(resolvePostAuthPath(callbackUrl, '/feed'));
        return;
      }

      // The person is now signed in. They land on the onboarding decision
      // card, which is where they choose between building a profile now or
      // heading straight to the prototype home page.
      router.replace('/welcome');
    } catch (error) {
      // Maps the failure onto wrong / expired / locked and shows the banner.
      otp.handleVerifyError(error);
      otp.clearDigits();
      otp.focusBox(0);
    } finally {
      setVerifying(false);
    }
  }

  async function handleResend() {
    if (!identifier) return;

    setResendError(null);
    setResending(true);
    try {
      await resendOtp({ identifier });
      otp.startTimer();
      otp.clearOtpFailure();
      otp.clearDigits();
      otp.focusBox(0);
    } catch (error) {
      setResendError(
        displayMessage(error, 'Something went wrong. Please try again.')
      );
    } finally {
      setResending(false);
    }
  }

  return (
    <OtpView
      destination={identifier || 'user@***.com'}
      backHref={isOrg ? (isLogin ? '/org/login' : '/org/signup') : isLogin ? '/login' : '/signup'}
      digits={otp.digits}
      onDigitChange={otp.handleChange}
      onDigitKeyDown={otp.handleKeyDown}
      onDigitPaste={otp.handlePaste}
      inputRef={otp.setInputRef}
      resendIn={otp.formattedTime}
      resendDisabled={!otp.isResendEnabled || resending}
      onSubmit={submitCode}
      onResend={handleResend}
      loading={verifying}
      error={otp.otpFailure?.message ?? resendError}
    />
  );
}

export default function OtpPage() {
  return (
    <Suspense fallback={<AuthScreenSkeleton />}>
      <OtpScreen />
    </Suspense>
  );
}
