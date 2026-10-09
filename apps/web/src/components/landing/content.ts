import type { IconName } from './icons';

/**
 * Landing page copy. Everything here comes from the AEMS Master Development
 * Document (rev 1.0) - no invented statistics, partners or testimonials.
 */

export const NAV_LINKS = [
  { href: '#who', label: 'Who it is for' },
  { href: '#posts', label: 'What you can share' },
  { href: '#platform', label: 'Platform' },
  { href: '#how', label: 'How it works' },
] as const;

/** Master doc 4.2 - personas are profile contexts, not separate accounts. */
export const PERSONAS = [
  { name: 'Student', note: 'Projects, thesis, internships' },
  { name: 'Researcher', note: 'Papers, labs, collaboration' },
  { name: 'Mentor', note: 'Guidance and knowledge sharing' },
  { name: 'Employee', note: 'Professional work and hiring' },
  { name: 'Freelancer', note: 'Gigs and independent work' },
] as const;

/** Master doc 7.1.2 - organisation types. */
export const ORGANISATIONS = [
  {
    name: 'Universities',
    note: 'Showcase student work, verify your students and run opportunities.',
  },
  {
    name: 'Companies & startups',
    note: 'Post jobs, internships and problem statements and find talent.',
  },
  {
    name: 'Incubators',
    note: 'Share funding calls and challenges with the right founders.',
  },
] as const;

/** Master doc 3.1.2 - the 15 universal post types, four domains. */
export const POST_DOMAINS: ReadonlyArray<{
  title: string;
  blurb: string;
  items: readonly string[];
}> = [
  {
    title: 'Academic & Research',
    blurb: 'Work that deserves to be found and credited.',
    items: ['UG STEM Project', 'PG Project', 'Thesis', 'Research Paper'],
  },
  {
    title: 'Ventures & Innovation',
    blurb: 'From first idea to a real venture.',
    items: ['Startup Idea', 'Startup Venture', 'Problem Statement'],
  },
  {
    title: 'Talent & Opportunities',
    blurb: 'Roles that fit the people on the platform.',
    items: [
      'Internship Opening',
      'Job Opening',
      'Freelance Gig',
      'Mentor Opportunity',
    ],
  },
  {
    title: 'Ecosystem & Enablement',
    blurb: 'The events and resources around innovation.',
    items: [
      'Hackathon',
      'Challenge / Competition',
      'Funding Opportunity',
      'Lab Resource',
    ],
  },
];

export interface Feature {
  icon: IconName;
  title: string;
  body: string;
}

/** Master doc 5.1 - functional areas. */
export const FEATURES: readonly Feature[] = [
  {
    icon: 'user',
    title: 'One profile, every role',
    body: 'A single account with up to five personas. No second login when you move from student to mentor.',
  },
  {
    icon: 'file',
    title: 'Universal posts and feed',
    body: 'Publish any of the 15 post types and discover work through a shared social feed.',
  },
  {
    icon: 'lock',
    title: 'IP protection and NDA gating',
    body: 'Mark projects Open, Ready to Patent or Patented. Protected files stay behind a digital NDA.',
  },
  {
    icon: 'briefcase',
    title: 'Hiring that stays organised',
    body: 'Organisations move candidates from posting to shortlist, interview and offer in one flow.',
  },
  {
    icon: 'flask',
    title: 'Shared lab resources',
    body: 'List equipment and book lab time, so facilities do not sit idle.',
  },
  {
    icon: 'wallet',
    title: 'Wallet and tokens',
    body: 'A transparent token ledger with payments handled through Razorpay.',
  },
  {
    icon: 'star',
    title: 'Mentoring and peer reviews',
    body: 'Connect with mentors and build a public record of feedback on your work.',
  },
  {
    icon: 'shield',
    title: 'Verification and audit',
    body: 'Organisations are checked against a government-approved dataset, and admin actions are logged.',
  },
];

export const STEPS = [
  {
    title: 'Sign up and verify',
    body: 'Create an account with your email and mobile number, then confirm the one-time code.',
  },
  {
    title: 'Build your profile',
    body: 'Start with the basics. More details are asked only when a feature needs them.',
  },
  {
    title: 'Post or discover',
    body: 'Share your work, or browse projects, opportunities and resources.',
  },
  {
    title: 'Collaborate and grow',
    body: 'Apply, mentor, review, book labs and build your reputation over time.',
  },
] as const;

export const TRUST = [
  'Email and mobile verification at sign-up',
  'Sessions that expire when you are idle',
  'Organisation verification before posting rights',
  'An append-only audit trail for admin actions',
] as const;
