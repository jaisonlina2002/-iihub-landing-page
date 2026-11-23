'use client';

import { use } from 'react';

import LegalPage, { legalFrom } from '@/features/identity/components/LegalPage';
import { LEGAL_CONTACT, LEGAL_VERSION_LINE, grievanceContactText } from '@/shared/utils/legal';

/**
 * The Privacy Policy and the notice the Digital Personal Data Protection Act,
 * 2023 asks for: what is collected, why, for how long, who sees it, how to
 * withdraw consent, use your rights and complain. Written from what I2HUB
 * actually keeps today (see docs/legal/india-privacy-baseline.md). When the
 * text changes, change LEGAL_VERSION in lib/legal.ts and TERMS_VERSION in the
 * identity service together.
 */
export default function PrivacyPage({
  searchParams,
}: {
  searchParams?: Promise<{ from?: string | string[] }>;
}) {
  // Next 15 hands page props over as a Promise; unwrap it with use() in a client page.
  const query = searchParams ? use(searchParams) : undefined;
  return (
    <LegalPage
      from={legalFrom(query)}
      current="privacy"
      title="Privacy Policy"
      subtitle="What we collect, why, who sees it, and how you stay in control."
      version={LEGAL_VERSION_LINE}
      sections={[
        {
          heading: 'Who is responsible for your data',
          body: [
            `${LEGAL_CONTACT.entity} runs I2HUB and decides why and how your personal data is used (a "Data Fiduciary" under the Digital Personal Data Protection Act, 2023). This policy is our notice to you under that law.`,
            'We use your data only for the purposes below, and only with your consent or where the law allows. We do not sell your data and we do not show targeted advertising.',
          ],
        },
        {
          heading: 'What we collect, and why',
          body: [
            'Account and sign-in: your name, email address, mobile number (if you add one), a one-way hash of your password, and your date of birth. We use these to create your account, sign you in, send security codes and keep the account safe. Your date of birth is private. We use it only to check that you are old enough to use I2HUB.',
            'Profile: your username, photo, cover, location, About text, personas, education, work history, skills, languages, certifications, links and resume. We use these to show your profile as you choose (see "Who can see your profile").',
            'Posts and activity: the posts and files you publish, your reviews, likes, reshares, connections, follows and blocks. We use these to run the feed, send you notifications and let people respond to you.',
            'Notifications and alerts: your notification settings, the alerts you create, and the hour you chose for the daily email digest. We use these to send you only what you asked for.',
            'Credits: the record of credits added, charged and refunded. We keep it because it is a financial record.',
            'Security and logs: sign-in events, the device and IP address used, and changes to your account. We keep them to protect the platform and to meet legal duties. In Settings we show you the approximate city of each device, worked out on our own servers from a shortened form of its network address; we do not store the city. IP geolocation by DB-IP (db-ip.com), used under the CC BY 4.0 licence.',
            'Google sign-in (optional): if you choose it, Google shares your name, email address and profile photo with us. We use them to create or sign in to your account.',
          ],
        },
        {
          heading: 'Features that use your public profile',
          body: [
            'People you may know and custom alerts use information that is already public on profiles: your college or school, organisation, city, personas and skills. Another person can create an alert such as "posts from people at my school", and we can suggest you to people who share your school or organisation.',
            'This applies only if your profile is public and the switch "Let alerts and suggestions use my profile" in Settings is on. Turn it off at any time. Nothing private is ever used, and these features never reveal more than your public profile already does.',
          ],
        },
        {
          heading: 'Children and young people',
          body: [
            'You must be at least 13 to use I2HUB. If you are under 18, you need the consent of a parent or legal guardian, and we may ask you to show it.',
            'We do not show targeted advertising to anyone. People under 18 are treated like other members for search, suggestions and alerts, and their public profile can be found and used as described above; they can switch that off in Settings or make their profile private.',
          ],
        },
        {
          heading: 'Who can see your profile',
          body: [
            'You choose: public, private, or custom (only the groups and people you pick). Your email address and mobile number stay hidden unless you turn that off. Your date of birth is never shown to anyone. A post is shown to the people the post\'s type and your profile settings allow.',
          ],
        },
        {
          heading: 'Who we share your data with',
          body: [
            'We share data only with companies that help us run I2HUB, and only for that purpose: services that send emails and security codes, hosting and storage providers, and Google if you use Google sign-in. They must protect your data and may use it only on our instructions. We share data with the authorities only when the law requires it.',
            'Your data may be stored or processed on servers outside India. We transfer it only where Indian law allows, and we keep the same protection.',
          ],
        },
        {
          heading: 'Email',
          body: [
            'We send security codes and messages about your account. We send the daily email digest only if you switch it on, at the hour you pick, and only with the alerts you chose to receive by email. Every digest has a link that stops it with one click, and you can also switch it off in Settings.',
          ],
        },
        {
          heading: 'How long we keep your data',
          body: [
            'Notifications are deleted after 60 days. Your profile, posts and settings are kept until you delete your account. Sign-in and security logs are kept for at least one year, as the law requires.',
            'When you delete your account we remove your profile, education, work history, resume, posts and files, reviews, likes, connections, follows, alerts and settings, and the notifications about you. We must keep two records with your name, email, mobile number, photo and date of birth removed: the record of credit movements (a financial record) and our security log.',
          ],
        },
        {
          heading: 'Your choices and your rights',
          body: [
            'You can withdraw your consent as easily as you gave it: every switch in Settings works at once. You can see and correct your details in your profile and in Account details.',
            'You can ask to delete your account yourself, in Settings under "Account deletion". You can also ask to see what we hold about you, to correct it, to delete it, to name someone to act for you if you die or cannot act, and to complain. Write to our Grievance Officer below. We answer within the time the law sets, and we aim to do it sooner.',
          ],
        },
        {
          heading: 'How we protect your data',
          body: [
            'Passwords are stored as one-way hashes. Sign-in cookies are protected, repeated failed attempts are limited, access to data is restricted, and sign-ins and account changes are written to a log that cannot be edited. If a data breach affects you, we will tell you and the Data Protection Board of India as the law requires.',
          ],
        },
        {
          heading: 'Cookies',
          body: [
            'We use cookies only to keep you signed in and to keep your session safe. We do not use advertising or tracking cookies.',
          ],
        },
        {
          heading: 'Complaints and the Grievance Officer',
          body: [
            grievanceContactText(),
            'We acknowledge a complaint within 24 hours and aim to resolve it within 15 days. If you are not satisfied, you can complain to the Data Protection Board of India after you have used this route.',
          ],
        },
        {
          heading: 'Changes to this policy',
          body: [
            'When we change this policy we update the version and date above, and we tell you in the app and by email if a change affects how we use your data. If a change needs your consent, we will ask for it.',
          ],
        },
      ]}
    />
  );
}
