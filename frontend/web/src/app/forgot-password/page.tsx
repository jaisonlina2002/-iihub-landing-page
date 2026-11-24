import type { Metadata } from 'next';
import { Suspense } from 'react';
import { NOINDEX } from '@/shared/utils/site';
import { ForgotPasswordScreen } from '@/features/identity/components/ForgotPasswordForm';
import { AuthScreenSkeleton } from '@/shared/layout/PageSkeletons';

export const metadata: Metadata = {
  title: 'Forgot your password',
  description: 'Request a verification code to reset the password on your I2HUB account.',
  robots: NOINDEX,
};

/**
 * Password recovery request (M2-4-09).
 *
 * The screen reads the query string (which sign-in the person came from), so
 * it sits inside a Suspense boundary; the form itself owns all the state.
 */
export default function ForgotPasswordPage() {
  return (
    <Suspense fallback={<AuthScreenSkeleton />}>
      <ForgotPasswordScreen />
    </Suspense>
  );
}
