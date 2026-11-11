import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ResetPasswordScreen } from '@/components/auth/ResetPasswordForm';
import { AuthScreenSkeleton } from '@/components/app/PageSkeletons';

export const metadata: Metadata = {
  title: 'Reset your password',
  description:
    'Enter the verification code from I2Hub and choose a new password.',
};

/**
 * Password reset (M2-4-09).
 *
 * `ResetPasswordScreen` reads `?identifier=` with `useSearchParams`, which
 * Next requires to be inside a Suspense boundary so the rest of the page can
 * still be statically rendered.
 */
export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<AuthScreenSkeleton />}>
      <ResetPasswordScreen />
    </Suspense>
  );
}
