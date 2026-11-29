import { dropHubLinks, HUB_POST_TYPES } from './post-visibility';

/**
 * The Code & Document Hub belongs to project and startup posts only. Events,
 * openings, mentoring, lab slots and the other ecosystem posts are different
 * in nature: their hub links are dropped when the post is saved.
 */
describe('Code & Document Hub: only on project and startup posts', () => {
  const links = () => ({
    documentPdfUrl: 'https://files.example/a.pdf',
    githubRepoUrl: 'https://github.com/x/y',
    googleDriveUrl: 'https://drive.example/f',
    demoVideoUrl: 'https://video.example/v',
    venue: 'IIT Madras',
  });

  it('keeps the hub on the six project and startup types', () => {
    expect([...HUB_POST_TYPES].sort()).toEqual(
      ['pg_project', 'research_paper', 'startup_idea', 'startup_venture', 'thesis', 'ug_stem_project'],
    );
    for (const type of HUB_POST_TYPES) {
      const details = links();
      expect(dropHubLinks(type, details)).toBe(false);
      expect(details.githubRepoUrl).toBe('https://github.com/x/y');
    }
  });

  it('drops hub links from events, openings, mentoring, lab slots and ecosystem posts', () => {
    const others = [
      'event', 'internship_opening', 'job_opening', 'freelance_gig', 'mentor_opportunity',
      'lab_resource', 'hackathon', 'challenge_competition', 'funding_opportunity', 'problem_statement',
    ];
    for (const type of others) {
      const details: Record<string, unknown> = links();
      expect(dropHubLinks(type, details)).toBe(true);
      expect(details).toEqual({ venue: 'IIT Madras' });
    }
  });

  it('reports nothing to drop when there were no hub links', () => {
    expect(dropHubLinks('event', { venue: 'Chennai' })).toBe(false);
  });
});
