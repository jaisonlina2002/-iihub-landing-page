'use client';

import LegalPage, { legalFrom } from '@/components/auth/LegalPage';

/**
 * Privacy policy destination: a plain-language draft pending legal review that
 * describes the data I2HUB actually keeps today.
 */
export default function PrivacyPage({ searchParams }: { searchParams?: { from?: string } }) {
  return (
    <LegalPage
      from={legalFrom(searchParams)}
      current="privacy"
      title="Privacy Policy"
      subtitle="How we collect, use and protect your information."
      version="Version 2026-10-11 · Effective 11 October 2026"
      sections={[
        {
          heading: 'What we collect',
          body: 'Registration details such as your name, email address and mobile number; your password (kept only as a one-way hash); academic and project information; communication data; files you upload; and usage data. On your profile that can include a photo, location, education, work, skills, languages and links, and a resume if you upload one. For an organisation we keep its name, work domain, address, website and contact details.',
        },
        {
          heading: 'Why we collect it',
          body: 'To create and manage your account; display your profile and approved projects; provide verification, search, matching, notifications and support; improve the security, performance and services of the Platform; and comply with legal obligations. We also keep a record of sign-ins and account changes to prevent misuse.',
        },
        {
          heading: 'Who can see your profile',
          body: 'You choose: public, private, or custom (only some groups or people). Your email and mobile number stay hidden unless you turn that off. Projects, ideas and research you post publicly may be seen by other Users, institutions, sponsors, enterprises or the public, depending on the visibility you pick. You can change these settings at any time in My account.',
        },
        {
          heading: 'Who we share it with',
          body: 'We do not sell your data. We use service providers to send messages such as verification codes, and Google if you choose to sign in with Google. We may share information if the law requires it.',
        },
        {
          heading: 'Verification and AI checks',
          body: 'We may use manual review, institutional confirmation, originality checks, AI-assisted analysis and metadata checks on what you submit. These checks are assistive and are not conclusive proof of ownership.',
        },
        {
          heading: 'Personal data of other people',
          body: 'Do not upload sensitive personal data of other people, such as Aadhaar, bank details, health records, biometric data or private contact details, unless the law permits it and it is necessary. Do not post passwords, API keys or private customer data.',
        },
        {
          heading: 'How we protect it',
          body: 'Passwords are stored as hashes, sign-in cookies are protected, repeated failed attempts are limited, and sign-ins and account changes are written to an audit record.',
        },
        {
          heading: 'How long we keep it',
          body: 'For as long as your account exists. If you ask us to delete your account we remove your profile and personal details. Some security records may be kept longer where we need them for safety or the law.',
        },
        {
          heading: 'Your rights',
          body: 'Under the Digital Personal Data Protection Act, 2023 you can ask to see, correct or delete your data, and you can withdraw your consent. Use My account, or contact the I2HUB team.',
        },
        {
          heading: 'Cookies',
          body: 'We use cookies to keep you signed in and to keep your session safe. You can complete your profile later and choose what you share.',
        },
        {
          heading: 'Changes to this policy',
          body: 'When we change this policy we update the version and date above, and we will tell you if a change affects how we use your data.',
        },
      ]}
    />
  );
}
