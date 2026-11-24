/**
 * The 16 post types as the screens name them, and the codes the posts service
 * stores (`POST_TYPE_CODES` in the backend). Labels match the
 * landing page and the create screen; the codes are what travels over the API.
 */

const TYPES = [
  ['UG STEM Project', 'ug_stem_project'],
  ['PG Project', 'pg_project'],
  ['Thesis', 'thesis'],
  ['Research Paper', 'research_paper'],
  ['Startup Idea', 'startup_idea'],
  ['Startup Venture', 'startup_venture'],
  ['Internship Opening', 'internship_opening'],
  ['Job Opening', 'job_opening'],
  ['Freelance Gig', 'freelance_gig'],
  ['Problem Statement', 'problem_statement'],
  ['Event', 'event'],
  ['Hackathon', 'hackathon'],
  ['Challenge/Competition', 'challenge_competition'],
  ['Funding Opportunity', 'funding_opportunity'],
  ['Lab Resource', 'lab_resource'],
  ['Mentor Opportunity', 'mentor_opportunity'],
  // Institutions only (the server refuses it from anyone else).
  ['Announcement', 'announcement'],
] as const;

export type PostTypeCode = (typeof TYPES)[number][1];

const CODE_BY_LABEL = new Map<string, PostTypeCode>(TYPES.map(([label, code]) => [label, code]));
const LABEL_BY_CODE = new Map<string, string>(TYPES.map(([label, code]) => [code, label]));

/** "Hackathon" -> "hackathon"; undefined for a label that is not a post type. */
export const postTypeCode = (label: string): PostTypeCode | undefined => CODE_BY_LABEL.get(label);

/** "challenge_competition" -> "Challenge/Competition"; the code itself if it is unknown. */
export const postTypeLabel = (code: string): string => LABEL_BY_CODE.get(code) ?? code;
