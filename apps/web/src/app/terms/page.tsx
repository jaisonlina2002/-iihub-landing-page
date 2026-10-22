'use client';

import LegalPage from '@/components/auth/LegalPage';

/** Terms & Conditions destination (stub copy, pending legal review). */
export default function TermsPage() {
  return (
    <LegalPage
      current="terms"
      title="Terms & Conditions"
      subtitle="The rules for using Indian Innovators Hub."
      sections={[
        {
          heading: 'Your account',
          body: 'You are responsible for the information you provide and for keeping your password and verification codes private. One person, one account.',
        },
        {
          heading: 'Acceptable use',
          body: 'Share only work you have the right to share, represent your skills and credentials honestly, and treat other members with respect.',
        },
        {
          heading: 'Verification and tokens',
          body: 'Projects and credentials can be verified by the platform or by trusted members. Tokens and badges reflect that verification and may change if it is withdrawn.',
        },
        {
          heading: 'Ending your account',
          body: 'You can stop using I2Hub or ask us to delete your account at any time. We may suspend accounts that break these terms.',
        },
      ]}
    />
  );
}
