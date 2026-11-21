/**
 * M2-5-PST-02: the configured catalog of universal post types.
 *
 * Master Development Document 3.1.2 defines 16 post types across 4 domains.
 * This file is the ONLY place a post type's display label lives: the database
 * stores just the stable code, and posts_post_type_check (created by migration
 * 20261026100000_post_module, widened by 20261118120000_add_event_post_type and
 * by 20261121110000_institution_announcements) enforces that the code is one
 * of these 16 plus the institutions' announcement.
 *
 * Changing a code here without the matching CHECK constraint will make a post
 * insert fail at the database, so treat the codes as frozen.
 */

/** One domain group, as shown on the create-post screen. */
export interface PostDomain {
  readonly id: string;
  readonly label: string;
  readonly blurb: string;
}

/** One entry of the catalog handed to the UI. */
export interface PostType {
  /** The value stored in posts.post_type. Stable; never a display label. */
  readonly id: PostTypeCode;
  readonly label: string;
  readonly domain: PostDomainId;
}

/**
 * The 16 codes, exactly as the widened posts_post_type_check lists them.
 * Exported so the service, the tests and any future validator all read the
 * same list.
 */
export const POST_TYPE_CODES = [
  'ug_stem_project',
  'pg_project',
  'thesis',
  'research_paper',
  'startup_idea',
  'startup_venture',
  'problem_statement',
  'event',
  'internship_opening',
  'job_opening',
  'freelance_gig',
  'mentor_opportunity',
  'hackathon',
  'challenge_competition',
  'funding_opportunity',
  'lab_resource',
  // Institution Workspace step 4: institutions only (INSTITUTION_ONLY_POST_TYPES).
  'announcement',
] as const;

export type PostTypeCode = (typeof POST_TYPE_CODES)[number];

export const POST_DOMAIN_IDS = [
  'academic_research',
  'ventures_innovation',
  'talent_opportunities',
  'ecosystem_enablement',
] as const;

export type PostDomainId = (typeof POST_DOMAIN_IDS)[number];

export const POST_DOMAINS: readonly PostDomain[] = [
  {
    id: 'academic_research',
    label: 'Academic and Research',
    blurb: 'Work that deserves to be found and credited.',
  },
  {
    id: 'ventures_innovation',
    label: 'Ventures and Innovation',
    blurb: 'From first idea to a real venture.',
  },
  {
    id: 'talent_opportunities',
    label: 'Talent and Opportunities',
    blurb: 'Roles that fit the people on the platform.',
  },
  {
    id: 'ecosystem_enablement',
    label: 'Ecosystem and Enablement',
    blurb: 'The events and resources around innovation.',
  },
];

/**
 * The catalog, in the order a picker should offer it. The codes are the same
 * ones post-schema.spec.ts writes, so a post of any type fits one table with
 * no per-type columns.
 */
export const POST_TYPES: readonly PostType[] = [
  { id: 'ug_stem_project', label: 'UG STEM Project', domain: 'academic_research' },
  { id: 'pg_project', label: 'PG Project', domain: 'academic_research' },
  { id: 'thesis', label: 'Thesis', domain: 'academic_research' },
  { id: 'research_paper', label: 'Research Paper', domain: 'academic_research' },

  { id: 'startup_idea', label: 'Startup Idea', domain: 'ventures_innovation' },
  { id: 'startup_venture', label: 'Startup Venture', domain: 'ventures_innovation' },
  {
    id: 'problem_statement',
    label: 'Problem Statement',
    domain: 'ventures_innovation',
  },
  { id: 'event', label: 'Event', domain: 'ventures_innovation' },

  { id: 'internship_opening', label: 'Internship Opening', domain: 'talent_opportunities' },
  { id: 'job_opening', label: 'Job Opening', domain: 'talent_opportunities' },
  { id: 'freelance_gig', label: 'Freelance Gig', domain: 'talent_opportunities' },
  { id: 'mentor_opportunity', label: 'Mentor Opportunity', domain: 'talent_opportunities' },

  { id: 'hackathon', label: 'Hackathon', domain: 'ecosystem_enablement' },
  {
    id: 'challenge_competition',
    label: 'Challenge/Competition',
    domain: 'ecosystem_enablement',
  },
  {
    id: 'funding_opportunity',
    label: 'Funding Opportunity',
    domain: 'ecosystem_enablement',
  },
  { id: 'lab_resource', label: 'Lab Resource', domain: 'ecosystem_enablement' },
  // Institutions only (the drafts service enforces it).
  { id: 'announcement', label: 'Announcement', domain: 'ecosystem_enablement' },
];

/**
 * Narrow an untrusted string to a real code. The UI may send anything, so the
 * service checks before it ever reaches the database CHECK.
 */
export function isPostTypeCode(value: unknown): value is PostTypeCode {
  return (
    typeof value === 'string' && (POST_TYPE_CODES as readonly string[]).includes(value)
  );
}
