/**
 * Which feed cards carry the project workspace tabs — 🔒 Team Live Chat,
 * 📝 Research Blogs and 📁 Code & Document Hub. They belong to posts about a
 * project a team builds: the four Academic & Research types and the two
 * startup types. Job and internship openings keep 💬 Public Reviews and
 * 📣 Share & Promote and gain a third 📝 Apply tab with the applicant's
 * details; every other type keeps only the first two.
 *
 * To change who gets the workspace, edit this one list.
 */
export const WORKSPACE_POST_TYPES: ReadonlySet<string> = new Set([
  'ug_stem_project',
  'pg_project',
  'thesis',
  'research_paper',
  'startup_idea',
  'startup_venture',
]);

/** The tab keys that only workspace posts show. */
export const WORKSPACE_TAB_KEYS: ReadonlySet<string> = new Set(['chat', 'blogs', 'hub']);

/** Job and internship openings get the third Apply tab; nothing else does. */
export const OPENING_POST_TYPES: ReadonlySet<string> = new Set(['job_opening', 'internship_opening']);

export const showsWorkspace = (postType: string): boolean => WORKSPACE_POST_TYPES.has(postType);

/** The tabs one post shows, in their order: workspace tabs only on workspace posts, Apply only on openings. */
export function tabsFor<T extends { key: string }>(postType: string, tabs: readonly T[]): T[] {
  const visible = showsWorkspace(postType) ? [...tabs] : tabs.filter((tab) => !WORKSPACE_TAB_KEYS.has(tab.key));
  const opening = OPENING_POST_TYPES.has(postType);
  return visible.filter((tab) => tab.key !== 'apply' || opening);
}
