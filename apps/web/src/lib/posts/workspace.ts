/**
 * Which feed cards carry the project workspace tabs — 🔒 Team Live Chat,
 * 📝 Research Blogs and 📁 Code & Document Hub. They belong to posts about a
 * project a team builds: the four Academic & Research types and the two
 * startup types. Job and internship openings (and every other type) keep
 * only 💬 Public Reviews and 📣 Share & Promote, next to their Apply button
 * and stipend / salary tiles.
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

export const showsWorkspace = (postType: string): boolean => WORKSPACE_POST_TYPES.has(postType);

/** The tabs one post shows, in their order: workspace tabs only on workspace posts. */
export function tabsFor<T extends { key: string }>(postType: string, tabs: readonly T[]): T[] {
  return showsWorkspace(postType) ? [...tabs] : tabs.filter((tab) => !WORKSPACE_TAB_KEYS.has(tab.key));
}
