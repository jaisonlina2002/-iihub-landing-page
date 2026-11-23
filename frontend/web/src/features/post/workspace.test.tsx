import { showsWorkspace, tabsFor } from './workspace';

const TABS = [
  { key: 'reviews' }, { key: 'chat' }, { key: 'blogs' }, { key: 'hub' }, { key: 'promote' }, { key: 'apply' },
] as const;

describe('workspace tabs by post type', () => {
  it('gives project, research and startup posts all five tabs', () => {
    for (const type of ['ug_stem_project', 'pg_project', 'thesis', 'research_paper', 'startup_idea', 'startup_venture']) {
      expect(showsWorkspace(type)).toBe(true);
      expect(tabsFor(type, TABS).map((t) => t.key)).toEqual(['reviews', 'chat', 'blogs', 'hub', 'promote']);
    }
  });

  it('gives job and internship openings Public Reviews, Share & Promote and Apply', () => {
    for (const type of ['job_opening', 'internship_opening']) {
      expect(showsWorkspace(type)).toBe(false);
      expect(tabsFor(type, TABS).map((t) => t.key)).toEqual(['reviews', 'promote', 'apply']);
    }
  });

  it('treats every other type, and unknown ones, as no workspace', () => {
    for (const type of ['hackathon', 'freelance_gig', 'lab_resource', 'made_up_type']) {
      expect(tabsFor(type, TABS).map((t) => t.key)).toEqual(['reviews', 'promote']);
    }
  });
});
