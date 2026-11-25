'use client';

import { use } from 'react';

import LegalPage, { legalFrom } from '@/features/identity/components/LegalPage';
import { LEGAL_VERSION_LINE, grievanceContactText } from '@/shared/utils/legal';

/**
 * Terms & Conditions destination: the Indian Innovators Hub User Agreement &
 * Terms of Use. When the text changes, change LEGAL_VERSION in lib/legal.ts and
 * TERMS_VERSION in the identity service together, so new sign-ups record the
 * version they accepted.
 */
export default function TermsPage({
  searchParams,
}: {
  searchParams?: Promise<{ from?: string | string[] }>;
}) {
  // Next 15 hands page props over as a Promise; unwrap it with use() in a client page.
  const query = searchParams ? use(searchParams) : undefined;
  return (
    <LegalPage
      from={legalFrom(query)}
      current="terms"
      acceptTerms
      title="Terms & Conditions"
      subtitle="Indian Innovators Hub (IIHub) User Agreement & Terms of Use."
      version={LEGAL_VERSION_LINE}
      sections={[
        {
          heading: 'Purpose of the Platform',
          body: [
            'IIHub is an integrated innovation ecosystem portal for Indian students and innovators. By clicking "I Agree", creating an account, uploading content, posting a project or startup idea, or otherwise using IIHub, you accept these Terms and our Privacy Policy. "You" means any student, innovator, researcher, freelancer, mentor, college or institution, sponsor, investor, enterprise or other person who uses the Platform.',
            'IIHub lets Users upload and showcase academic projects, theses, research papers, prototypes, hardware designs, code and innovation work; post startup ideas, problem statements, challenges, hackathons, internship or project requirements and collaboration opportunities; seek verification, feedback, visibility, mentorship, sponsorship, talent matching or enterprise collaboration; and connect with colleges, students, freelancers, mentors, sponsors and organisations.',
            'IIHub is a platform and facilitator. We do not become a partner, employer, investor, co-founder, guarantor or legal representative of any User merely because they use the Platform.',
          ],
        },
        {
          heading: 'Eligibility and account accuracy',
          body: [
            'You must give accurate, current and complete information when you register, including your name, email, mobile number, institution, role and any professional or academic details we ask for.',
            'You are at least 13 years old. If you are below 18, you may use IIHub only with the consent of a parent or legal guardian, and we may ask you to show it. We do not show targeted advertising to anyone.',
            'You will not create duplicate, fake, impersonated or unauthorised accounts. You will keep your login credentials confidential and you are responsible for activity under your account. You will promptly update incorrect profile, project, institution or contact information.',
            'IIHub may suspend or remove accounts that give false information, misuse the Platform or break these Terms.',
          ],
        },
        {
          heading: 'User content and project submissions',
          body: [
            '"User Content" means projects, thesis work, research papers, startup ideas, problem statements, code, designs, images, videos, documents, comments, profiles and other material you upload or post.',
            'By uploading User Content you confirm that you own it or have the rights, licences, permissions and approvals to upload it. If the work was made as part of a college project, research programme, internship, employment, sponsored project or team effort, you have the required permission from your institution, guide, employer, sponsor, co-inventors or team members.',
            'You will not upload another person\'s project, code, thesis, research paper, design, dataset, image or idea without permission. You will credit co-authors, team members, guides, institutions, sponsors and sources where applicable. You will not upload content that is illegal, defamatory, obscene, hateful, discriminatory, fraudulent, misleading, harmful or infringing.',
          ],
        },
        {
          heading: 'Intellectual property ownership',
          body: [
            'IIHub does not claim ownership of your original projects, startup ideas, code, research, designs or other User Content. You keep ownership of content you own. If several people own the work, each owner must follow the ownership and permission rules in these Terms.',
            'You are responsible for deciding whether to protect an idea through confidentiality, copyright, design registration, trademark or patent procedures before you disclose it publicly.',
            'Licence to IIHub: you grant IIHub a worldwide, non-exclusive, royalty-free, transferable licence to host, store, reproduce, display, publish, index, verify, analyse, promote and make your User Content available through the Platform and its services.',
            'This licence lets IIHub run the portal, show project pages, enable search and discovery, verify submissions, provide AI-based checks, share approved project profiles and promote innovation stories. It does not transfer ownership of your work to IIHub.',
          ],
        },
        {
          heading: 'Public disclosure of ideas',
          body: [
            'Projects, startup ideas, problem statements and research material posted publicly on IIHub may be visible to other Users, institutions, sponsors, enterprises or the public, depending on the visibility setting you choose.',
            'Do not post confidential business plans, unpublished inventions, trade secrets, passwords, API keys, private customer data or sensitive personal information unless you intend to disclose them. If your idea may be patentable or commercially sensitive, consider protecting it, or use a private or restricted visibility setting, before you post it publicly.',
            'IIHub is not responsible for any loss of confidentiality, misuse or copying of an idea, or competitive disadvantage arising from content you choose to make public.',
          ],
        },
        {
          heading: 'Verification, AI checks and certification',
          body: [
            'IIHub may use manual review, institutional confirmation, plagiarism or originality checks, AI-assisted analysis, metadata checks or other methods to assess project submissions.',
            'Verification or certification shows only that a submission passed the checks IIHub applied at the time of review. It does not guarantee commercial value, technical correctness, patentability, investor interest, employment, admission, funding or success. AI-based originality or code checks are assistive and are not conclusive proof of ownership.',
            'IIHub may reject, flag, request changes to or remove any submission that appears incomplete, copied, misleading, unsafe or in breach of these Terms. When asked, you will cooperate by providing proof of ownership, institutional approval, team consent, source references or other documents.',
          ],
        },
        {
          heading: 'Prohibited conduct',
          body: [
            'You must not use IIHub to upload plagiarised, stolen or unauthorised content; misrepresent your identity, qualifications, institution, role, project ownership or achievements; or post fake projects, fake startup claims, fake job or internship offers, or misleading investment opportunities.',
            'You must not harass, stalk, threaten, defame, spam or exploit other Users; share malware, illegal software, pirated content, hacking tools or content that breaks Indian law; or scrape, reverse-engineer, disrupt, overload or try to gain unauthorised access to the Platform.',
            'You must not use the Platform for gambling, adult content, banned substances, weapons, terrorism, money laundering or other unlawful activity, or get around Platform fees, verification processes, security controls or moderation decisions.',
            'IIHub may remove content, restrict features, suspend accounts and report unlawful activity to the relevant authorities.',
          ],
        },
        {
          heading: 'Reviews, alerts, suggestions and notifications',
          body: [
            'A public review on a post is a comment, and it is public content under these Terms. Be honest and respectful: do not post fake, paid-for or abusive reviews.',
            'You can create custom alerts (up to 10, and up to 5 of those by email) that tell you about new posts matching conditions you choose. An alert looks only at the post and at the public profile of its author, and only when that author has a public profile and allows it. You can change or delete an alert at any time.',
            'We may suggest people and organisations you may know, using public profile details such as school, organisation and city. You can switch this off for your own profile in Settings. You can connect, follow, block and unblock other people. A blocked person cannot connect with you.',
            'Notifications about account security and decisions on your applications or verification cannot be switched off. Everything else you control in Settings.',
          ],
        },
        {
          heading: 'Collaboration, hiring and deals',
          body: [
            'IIHub may help Users find collaborators, freelancers, mentors, sponsors, institutions and enterprises. Any internship, job, freelance work, project partnership, sponsorship, investment, licensing or co-founder arrangement is solely between the Users taking part. IIHub is not a party to those agreements unless it signs a separate written agreement.',
            'Verify identity, qualifications, ownership, payment terms, deliverables, confidentiality and legal obligations yourself before you enter any arrangement. IIHub does not guarantee payment, quality of work, project completion, funding or the outcome of any collaboration.',
            'For paid work or sponsorships, use a separate written agreement covering scope, timeline, payment, IP ownership, confidentiality and dispute resolution.',
          ],
        },
        {
          heading: 'Fees, payments and taxes',
          body: [
            'Some IIHub services may be free, while others may need payment, for example premium visibility, verification, featured listings, event participation, sponsorship services or enterprise matching.',
            'If a paid service applies, you agree to pay the fees shown before or at the time of purchase. Fees are subject to applicable Indian taxes, including GST where it applies. Unless stated otherwise, fees already paid are non-refundable.',
            'IIHub may change pricing or introduce new paid features with reasonable advance notice. If you do not pay, paid services or related account features may be suspended.',
          ],
        },
        {
          heading: 'Privacy and data protection',
          body: [
            'IIHub collects and processes the information needed to run the Platform, such as registration details, academic and project information, communication data, uploaded files and usage data.',
            'You agree that IIHub may process this information to create and manage your account; display your profile and approved projects; provide verification, search, matching, notifications and support; improve Platform security, performance and services; and comply with legal obligations.',
            'IIHub handles personal data under its Privacy Policy and applicable Indian data-protection law. Do not upload sensitive personal data of third parties, such as Aadhaar, bank details, health records, biometric data or private contact details, unless the law permits it and it is necessary.',
          ],
        },
        {
          heading: 'Content moderation and removal',
          body: [
            'IIHub may review, edit, hide, restrict or remove User Content without prior notice if it believes the content breaks these Terms, infringes someone\'s rights, is unlawful, unsafe, fraudulent or harmful, damages the Platform, its Users or its reputation, or is the subject of a valid legal complaint or a government or law-enforcement request.',
            'You may report infringing or harmful content through the Platform\'s report or contact mechanism. IIHub will review reports reasonably and may ask for supporting evidence.',
          ],
        },
        {
          heading: 'Termination and suspension',
          body: [
            'You may delete your account yourself in Settings under "Account deletion". Deleting it removes your profile, posts and personal details as the Privacy Policy explains, cannot be undone, and ends any unused credits. We keep the record of credit movements, with your personal details removed, because it is a financial record.',
            'IIHub may suspend or end your account immediately if you break these Terms, upload infringing or unlawful content, misuse the Platform or endanger other Users, fail to pay applicable fees, or engage in fraudulent, abusive or security-threatening conduct.',
            'On termination, IIHub may keep certain data as required by law, dispute resolution, fraud prevention or legitimate business records.',
          ],
        },
        {
          heading: 'Disclaimers',
          body: [
            'The Platform and all services are provided on an "as is" and "as available" basis. To the maximum extent permitted by law, IIHub does not warrant that the Platform will be uninterrupted, error-free or secure; that verification, AI checks, recommendations or matches will be accurate or complete; that projects, ideas or collaborations will lead to funding, employment, commercial success or legal protection; or that third-party Users, sponsors, institutions or enterprises will act lawfully or keep their commitments.',
          ],
        },
        {
          heading: 'Limitation of liability',
          body: [
            'To the maximum extent permitted by Indian law, IIHub is not liable for indirect, incidental, special, consequential or punitive damages, including loss of profits, business opportunities, data, goodwill or anticipated savings.',
            'IIHub\'s total liability for any claim relating to the Platform will not exceed the amount you paid to IIHub for the relevant service in the 12 months before the claim, or INR 1,000 if you made no payment. This limit does not apply where the law does not allow it to be excluded.',
          ],
        },
        {
          heading: 'Indemnity',
          body: [
            'You agree to indemnify and hold harmless IIHub, its founders, employees and authorised representatives from claims, damages, losses, legal fees and expenses arising from your User Content; your breach of these Terms; your violation of another person\'s intellectual property, privacy or legal rights; your misuse of the Platform; and any agreement, collaboration, payment or dispute between you and another User.',
          ],
        },
        {
          heading: 'Changes to these Terms',
          body: [
            'IIHub may update these Terms to reflect new features, legal requirements or operational changes. Material changes will be notified through the Platform, by email or on your account dashboard. If you keep using IIHub after an update, you accept the revised Terms.',
          ],
        },
        {
          heading: 'Governing law and disputes',
          body: [
            'These Terms are governed by the laws of India. Any dispute will first be tried through good-faith discussion. If it is not settled, it is subject to the exclusive jurisdiction of the competent courts at Chennai, Tamil Nadu, India, unless the law requires otherwise.',
          ],
        },
        {
          heading: 'Contact',
          body: [
            'For questions, content reports, IP complaints or legal notices, contact Indian Innovators Hub through the contact details published on www.indianinnovatorshub.in.',
          ],
        },
        {
          heading: 'Grievance redressal',
          body: [
            grievanceContactText(),
            'Under the Information Technology (Intermediary Guidelines and Digital Media Ethics Code) Rules, 2021 we acknowledge a complaint within 24 hours and aim to resolve it within 15 days. Complaints about personal data are handled as the Privacy Policy describes.',
          ],
        },
      ]}
    />
  );
}
