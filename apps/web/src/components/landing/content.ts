import type { IconName } from './icons';

/**
 * Landing page copy.
 *
 * Sources: the IIHub interactive prototype (pitch page), the Functional
 * Requirements Document section 3.2 (Pitch / Landing Page) and the AEMS Master
 * Development Document. Nothing here is an invented statistic, partner or
 * testimonial.
 */

export const NAV_LINKS = [
  { href: '#why', label: 'Why IIHub' },
  { href: '#ecosystem', label: 'The ecosystem' },
  { href: '#stakeholders', label: 'Who it is for' },
  { href: '#growth', label: 'How you grow' },
  { href: '#posts', label: 'What you can post' },
] as const;

/** FRD 2.2 / Master doc 4.2 - personas are profile contexts, not separate accounts. */
export const PERSONAS = [
  { name: 'Student', note: 'Projects, thesis, internships' },
  { name: 'Researcher', note: 'Papers, labs, collaboration' },
  { name: 'Mentor', note: 'Guidance and knowledge sharing' },
  { name: 'Employee', note: 'Professional work and hiring' },
  { name: 'Freelancer', note: 'Gigs and independent work' },
] as const;

/** Prototype: "It starts with one upload, then everything else connects to it". */
export const ONE_UPLOAD = [
  {
    title: 'Upload your work',
    body: 'A student shares a project, thesis or paper. It is the first thing on your profile.',
  },
  {
    title: 'It is protected and verified',
    body: 'Ownership is on record. Mark it Open, Ready to Patent or Patented, and keep protected files behind an NDA.',
  },
  {
    title: 'Opportunities open up',
    body: 'Internships, startup funding, industry challenges and shared lab resources now connect to that one upload.',
  },
] as const;

/** FRD 3.2 / FR-2.1 - the seven pillars of the "Single Ecosystem Network". */
export const PILLARS = [
  { name: 'Research', items: ['UG and PG projects', 'Thesis', 'Research papers'] },
  { name: 'Innovation', items: ['Startup ideas', 'Problem statements', 'Challenges and hackathons'] },
  { name: 'Entrepreneurship', items: ['Startup ventures', 'Co-founder discovery', 'Go-to-market opportunities'] },
  { name: 'Mentorship', items: ['Mentor opportunities', 'Expert guidance', 'Network and advisory'] },
  { name: 'Infrastructure', items: ['Lab resources', 'Equipment sharing', 'Infrastructure access'] },
  { name: 'Employment', items: ['Internship openings', 'Job openings', 'Freelance gigs'] },
  { name: 'Funding', items: ['Funding opportunities', 'Grants and schemes', 'Investor connect'] },
] as const;

/** FRD FR-2.3 - Stakeholder Value Matrix (the eight stakeholders and what each gets). */
export const STAKEHOLDERS: ReadonlyArray<{
  name: string;
  icon: IconName;
  gets: readonly string[];
}> = [
  { name: 'Students', icon: 'user', gets: ['Projects', 'Internships', 'Mentors'] },
  { name: 'Researchers', icon: 'flask', gets: ['Thesis', 'Papers', 'Funding'] },
  { name: 'Startups', icon: 'star', gets: ['Ideas', 'Mentors', 'Funding'] },
  { name: 'Corporates', icon: 'briefcase', gets: ['Talent', 'Innovation', 'Problem solving'] },
  { name: 'Universities', icon: 'building', gets: ['Showcase impact'] },
  { name: 'Incubators', icon: 'file', gets: ['Startup pipeline'] },
  { name: 'Investors', icon: 'wallet', gets: ['Deal flow'] },
  { name: 'Government', icon: 'shield', gets: ['Innovation tracking'] },
];

/** The 3E model (70:20:10) the prototype builds the platform around. */
export const THREE_E = [
  {
    number: 1,
    name: 'Education',
    share: 10,
    line: 'Learning through formal learning',
    result: 'Builds the foundation: knowledge and concepts',
    items: ['Courses and e-learning', 'Books, videos and journals', 'Certifications and training'],
  },
  {
    number: 2,
    name: 'Exposure',
    share: 20,
    line: 'Learning through others',
    result: 'Broadens perspective: guidance, feedback and connections',
    items: ['Mentoring and coaching', 'Peer networking and communities', 'Industry interactions and events'],
  },
  {
    number: 3,
    name: 'Experience',
    share: 70,
    line: 'Learning through doing',
    result: 'Builds capability: skills, confidence and real impact',
    items: ['Real projects and internships', 'Hackathons and competitions', 'Research, thesis and startups'],
  },
] as const;

/** Prototype: "How 3E applies in the IIHub ecosystem". */
export const THREE_E_IN_IIHUB = [
  { name: 'Academic repository', note: 'Courses, papers, thesis' },
  { name: 'Mentor and network', note: 'Mentors, experts, peers' },
  { name: 'Experience engine', note: 'Projects, internships' },
  { name: 'Startup and innovation', note: 'Ideas, build, scale' },
  { name: 'Career growth', note: 'Internships, jobs, freelance' },
  { name: 'Impact and recognition', note: 'Awards, success stories' },
] as const;

/** Prototype: "Student journey with the 3E model". */
export const JOURNEY = [
  'Learn',
  'Get exposure',
  'Gain experience',
  'Build a portfolio and skills',
  'Create impact and value',
  'Career or startup success',
] as const;

/** Master doc 3.1.2 - the 15 universal post types, four domains. */
export const POST_DOMAINS: ReadonlyArray<{
  title: string;
  blurb: string;
  items: readonly string[];
}> = [
  {
    title: 'Academic and Research',
    blurb: 'Work that deserves to be found and credited.',
    items: ['UG STEM Project', 'PG Project', 'Thesis', 'Research Paper'],
  },
  {
    title: 'Ventures and Innovation',
    blurb: 'From first idea to a real venture.',
    items: ['Startup Idea', 'Startup Venture', 'Problem Statement'],
  },
  {
    title: 'Talent and Opportunities',
    blurb: 'Roles that fit the people on the platform.',
    items: ['Internship Opening', 'Job Opening', 'Freelance Gig', 'Mentor Opportunity'],
  },
  {
    title: 'Ecosystem and Enablement',
    blurb: 'The events and resources around innovation.',
    items: ['Hackathon', 'Challenge / Competition', 'Funding Opportunity', 'Lab Resource'],
  },
];

/** Master doc 7.1.2 - organisation types, and what a page gives them. */
export const FOR_ORGANISATIONS = [
  {
    title: 'Organisations',
    who: 'Companies, startups, incubators, NGOs and government bodies',
    points: [
      'Post internships, jobs, challenges and funding calls',
      'Find verified talent by project, not just by resume',
      'Get your own organisation page, verified by your work email domain',
    ],
  },
  {
    title: 'Institutions',
    who: 'Colleges, universities and research institutes',
    points: [
      'Showcase student and faculty work in one place',
      'Verify your students and track innovation activity',
      'List lab resources and equipment for others to book',
    ],
  },
] as const;

export const TRUST = [
  'Email and mobile verification at sign-up',
  'Sessions that expire when you are idle',
  'Organisation verification before posting rights',
  'An append-only audit trail for admin actions',
] as const;
