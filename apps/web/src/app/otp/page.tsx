'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import OtpView from '@/components/auth/OtpView';
import { useOtpTimer } from '@/hooks/useOtpTimer';
import { resendOtp, verifyOtp } from '@/lib/api/auth';

function OtpScreen() {
  const searchParams = useSearchParams();

  const identifier = searchParams.get('identifier') ?? '';

  const [verifying, setVerifying] = useState(false);
  const [resending, setResending] = useState(false);
  const [resendError, setResendError] = useState<string | null>(null);

  // Declared before the handlers below so they can close over it.
  const otp = useOtpTimer();
  const router = useRouter();

  async function submitCode(code: string) {
    if (!identifier) {
      setResendError('Missing account details. Please sign up again.');
      return;
    }

    setVerifying(true);
    try {
      const result = await verifyOtp({ identifier, otp: code });

      // An *_admin account is verified but NOT signed in: the backend rejects
      // sign-in for every non-active account state. Sending it to /welcome
      // would strand it behind a guard it can never clear, so it is routed to
      // the login notice that says an administrator must approve it first.
      const accountState =
        typeof result.accountState === 'string' ? result.accountState : '';

      if (accountState === 'pending_approval') {
        router.push('/login?pending_approval=1');
        return;
      }

      // The person is now signed in. They land on the onboarding decision
      // card, which is where they choose between building a profile now or
      // heading straight to the prototype home page.
      router.push('/welcome');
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
        error instanceof Error
          ? error.message
          : 'Something went wrong. Please try again.'
      );
    } finally {
      setResending(false);
    }
  }

  return (
    <OtpView
      destination={identifier || 'user@***.com'}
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
    <Suspense fallback={null}>
      <OtpScreen />
    </Suspense>
  );
}
