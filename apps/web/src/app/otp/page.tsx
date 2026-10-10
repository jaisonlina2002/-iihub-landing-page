'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import OtpView from '@/components/auth/OtpView';
import { useOtpTimer } from '@/hooks/useOtpTimer';
import { resendOtp, verifyOtp } from '@/lib/api/auth';

function OtpScreen() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const identifier = searchParams.get('identifier') ?? '';

  const [verifying, setVerifying] = useState(false);
  const [resending, setResending] = useState(false);
  const [resendError, setResendError] = useState<string | null>(null);

  // Declared before the handlers below so they can close over it.
  const otp = useOtpTimer();

  async function submitCode(code: string) {
    if (!identifier) {
      setResendError('Missing account details. Please sign up again.');
      return;
    }

    setVerifying(true);
    try {
      const result = await verifyOtp({ identifier, otp: code });

      // Verified: active accounts get the "account verified" notice on
      // /login; *_admin accounts land in pending_approval, cannot sign in
      // yet (backend blocks every non-active state), so they get a
      // "waiting for approval" notice instead.
      const accountState =
        typeof result.accountState === 'string' ? result.accountState : '';

      router.push(
        accountState === 'pending_approval'
          ? '/login?pending_approval=1'
          : '/login?verified=1'
      );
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
