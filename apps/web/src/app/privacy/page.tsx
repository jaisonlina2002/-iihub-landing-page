'use client';

import LegalPage from '@/components/auth/LegalPage';

/** Privacy policy destination (stub copy, pending legal review). */
export default function PrivacyPage() {
  return (
    <LegalPage
      current="privacy"
      title="Privacy Policy"
      subtitle="How we collect, use and protect your information."
      sections={[
        {
          heading: 'What we collect',
          body: 'Your name, email address, mobile number and the details you add to your profile. We do not sell your data.',
        },
        {
          heading: 'Why we collect it',
          body: 'To create your account, verify it with a one-time code, and show your profile to other members where you have chosen to make it visible.',
        },
        {
          heading: 'Your choices',
          body: 'You can complete your profile later, and you may request deletion of your account and associated data at any time.',
        },
      ]}
    />
  );
}
