/**
 * The 16 universal post types (Master Development Document 3.1.2), plus the
 * institutions' announcement, as the
 * stable codes the database CHECK constraint allows. Display labels belong to
 * the catalog (PST-02); this list is only what a draft or publish request may
 * name, so a typo is a 400 here instead of a constraint error later.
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

/** Types only an institution account may post; the service refuses them from anyone else. */
export const INSTITUTION_ONLY_POST_TYPES: readonly PostTypeCode[] = ['announcement'];

export function postTypeAllowedFor(postType: string, accountType: string): boolean {
  return !INSTITUTION_ONLY_POST_TYPES.includes(postType as PostTypeCode) || accountType === 'institution';
}

/** Fields a post needs before it can be published. A draft may be empty. */
export type PublishField = 'title' | 'body';

/**
 * Required at publish, per type. Product has not documented type-specific
 * rules yet, so every type shares the prototype's rule ("add a title and
 * description before publishing"). A type with its own rules gets an entry in
 * PUBLISH_REQUIRED_BY_TYPE; nothing else has to change.
 */
export const DEFAULT_PUBLISH_REQUIRED: readonly PublishField[] = ['title', 'body'];
export const PUBLISH_REQUIRED_BY_TYPE: Partial<Record<PostTypeCode, readonly PublishField[]>> = {};

export function publishRequiredFields(postType: string): readonly PublishField[] {
  return PUBLISH_REQUIRED_BY_TYPE[postType as PostTypeCode] ?? DEFAULT_PUBLISH_REQUIRED;
}
