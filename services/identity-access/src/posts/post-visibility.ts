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
