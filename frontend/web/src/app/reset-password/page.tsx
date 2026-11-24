import type { Metadata } from 'next';
import { Suspense } from 'react';
import { NOINDEX } from '@/shared/utils/site';
import { ResetPasswordScreen } from '@/features/identity/components/ResetPasswordForm';
import { AuthScreenSkeleton } from '@/shared/layout/PageSkeletons';

export const metadata: Metadata = {
  title: 'Reset your password',
  description: 'Enter the verification code from I2HUB and choose a new password.',
  robots: NOINDEX,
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
