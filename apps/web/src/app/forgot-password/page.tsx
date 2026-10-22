import type { Metadata } from 'next';
import ForgotPasswordForm from '@/components/auth/ForgotPasswordForm';

export const metadata: Metadata = {
  title: 'Forgot your password',
  description:
    'Request a verification code to reset the password on your I2Hub account.',
};

/**
 * Password recovery request (M2-4-09).
 *
 * Server component: the form owns all of the state, so the page only has to
 * render it and contribute the document title.
 */
export default function ForgotPasswordPage() {
  return <ForgotPasswordForm />;
}
