/** Feed visibility is decided here and only here (M2-5-PST-09).
 *
 * Today's rule, verbatim: every signed-in member may read every published,
 * not-deleted post; no draft is readable through the feed routes. When the
 * product answers the open questions below, the change happens in this one
 * function and nowhere else.
 *
 * Open product questions (deliberately unanswered here):
 * - everyone vs connections only
 * - do profile privacy settings (profile_visibility) apply to posts
 * - any ranking beyond newest-first (published_at desc)
 * - hide/report/delete handling beyond the poster's own discard-a-draft
 * - are organisation/institution posts labelled with the body's name (they
 *   are, with the body's display name - see accountsFor)
 * - can anonymous visitors see published posts (today: no session, no feed)
 */
export function canViewPublished(
  _viewerUserId: string,
  post: { status: string; deletedAt: Date | null },
): boolean {
  return post.status === 'published' && post.deletedAt === null;
}

/**
 * Only posts in these two categories can be put behind an NDA: Academic &
 * Research and Ventures & Innovation. Event, the Talent/Opportunity roles and
 * the Ecosystem types (hackathons, competitions, funding, lab resources) are
 * never gated - even if a stray `ip` value says "Ready for patent". This keeps
 * NDA protection on the IP-bearing work (projects, research, startups) and
 * off public notices and events.
 */
const NDA_POST_TYPES = new Set([
  // academic_research
  'ug_stem_project',
  'pg_project',
  'thesis',
  'research_paper',
  // ventures_innovation (event is deliberately excluded)
  'startup_idea',
  'startup_venture',
  'problem_statement',
]);

/**
 * The IP statuses that put a post's body and files behind an NDA (project
 * plan objective #5: "All IP-sensitive content NDA-gated, never publicly
 * accessible"). Two keys carry the status because the create form writes
 * `ip` ("Ready for patent") and the hub/autofill writes `patentStatus`
 * ("READY_FOR_PATENT"); a post may carry either or both. Anything else -
 * including an absent or malformed value - is not gated, and a gated post
 * stays visible as a card: only its body, excerpt and files are withheld.
 *
 * The rule lives here with canViewPublished so feed visibility has one home.
 */
const GATED_IP_VALUES = new Set(['ready for patent', 'patented']);
const GATED_PATENT_VALUES = new Set(['ready_for_patent', 'patented']);

export function isNdaGated(postType: string, details: unknown): boolean {
  if (!NDA_POST_TYPES.has(postType)) return false;
  if (!details || typeof details !== 'object' || Array.isArray(details)) return false;
  const record = details as Record<string, unknown>;
  const ip = typeof record['ip'] === 'string' ? record['ip'].trim().toLowerCase() : '';
  if (GATED_IP_VALUES.has(ip)) return true;
  const patent = typeof record['patentStatus'] === 'string' ? record['patentStatus'].trim().toLowerCase() : '';
  return GATED_PATENT_VALUES.has(patent);
}

/** True when a post type belongs to a category that may carry an NDA. */
export function isNdaEligibleType(postType: string): boolean {
  return NDA_POST_TYPES.has(postType);
}

/** Detail keys a locked viewer never receives: they link straight to the protected files. */
export const PROTECTED_DETAIL_KEYS = [
  'documentPdfUrl',
  'githubRepoUrl',
  'googleDriveUrl',
  'demoVideoUrl',
  'repo',
  'results',
  'doi',
  'archive',
  'deck',
] as const;
