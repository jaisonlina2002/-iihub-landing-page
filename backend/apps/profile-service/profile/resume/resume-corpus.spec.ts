import fs from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from '@jest/globals';

import { parseResumeText, RESUME_LIMITS } from './resume-parser';

// Golden corpus: one fixture per format the parser must not regress on. Each
// fixture is synthetic (fictional names, example emails, example companies);
// the corpus is the contract every change to the parser is held to. If a
// change breaks one of these, the change is wrong - not the corpus.
//
// Fixtures are plain .txt so every format family the parser sees through a
// real upload (or a hand-typed paste) is exercised. PDF quirks are covered
// by the pdf-parse + resume-text unit tests instead.

// ESM mode (jest runs with --experimental-vm-modules): there is no
// __dirname here, so resolve like the route-audit spec does - jest runs
// with cwd at the package root.
const FIXTURES = path.resolve(
  process.cwd(),
  'apps',
  'profile-service',
  'profile',
  'resume',
  '__fixtures__',
);
const parse = (name: string) =>
  parseResumeText(fs.readFileSync(path.join(FIXTURES, name), 'utf8'));

describe('resume corpus: real-world format families', () => {
  describe('modern clean format', () => {
    const parsed = parse('clean-modern.txt');

    it('reads the name and contact block', () => {
      expect(parsed.fullName).toBe('Priya Raghavan');
      expect(parsed.email).toBe('priya.r@example.com');
      expect(parsed.location).toBe('Chennai, Tamil Nadu');
      expect(parsed.linkedin).toBe('https://linkedin.com/in/testpriya');
    });

    it('reads exactly one education entry with dates and grade', () => {
      expect(parsed.education).toHaveLength(1);
      expect(parsed.education[0]).toMatchObject({
        institution: 'PSG College of Technology',
        level: 'bachelor',
        startYear: 2018,
        endYear: 2022,
        grade: '8.9 CGPA',
      });
    });

    it('reads the single role without a spurious end date', () => {
      expect(parsed.experience).toHaveLength(1);
      expect(parsed.experience[0]).toMatchObject({
        organisation: 'Example Corp',
        title: 'Backend Engineer',
        startYear: 2021,
        startMonth: 6,
      });
      expect(parsed.experience[0].endYear).toBeUndefined();
    });

    it('reads skills and keeps the summary, without the headings', () => {
      expect(parsed.skills).toEqual(
        expect.arrayContaining([
          'Node.js',
          'PostgreSQL',
          'Docker',
          'TypeScript',
        ]),
      );
      expect(parsed.about).toBeDefined();
      expect(parsed.about).toContain('Backend engineer');
    });
  });

  describe('Indian numbered format with Wingdings bullets and year-prefixed school lines', () => {
    const parsed = parse('indian-numbered.txt');

    it('splits the three year-labelled education lines into entries', () => {
      expect(parsed.education).toHaveLength(2);
      expect(parsed.education[0]).toMatchObject({
        institution: 'Green Valley Engineering College',
        level: 'bachelor',
        degree: 'B.E in Electronics and Instrumentation',
        grade: '8.10 CGPA',
      });
      expect(parsed.education[1]).toMatchObject({
        institution: 'Central School West',
        level: 'higher_secondary',
        degree: '12th Standard, CBSE board',
        grade: '82.0%',
      });
    });

    it('reads both numbered roles, keeping employer out of the city', () => {
      expect(parsed.experience).toHaveLength(2);
      expect(parsed.experience[0]).toMatchObject({
        organisation: 'Southern Power Reprocessing Plant (P3B), NPCIL',
        title: 'ECIL Consultant Engineer',
        startYear: 2011,
        startMonth: 12,
        endYear: 2014,
      });
      expect(parsed.experience[1]).toMatchObject({
        organisation: 'B.S. VENKATADRI INSTRUMENTATION MANPOWER SUPPLY',
        title: 'Instrumentation Supervisor',
        startYear: 2015,
        startMonth: 4,
      });
    });

    it('keeps the bulleted skills and drops the prose lines', () => {
      expect(parsed.skills).toEqual(
        expect.arrayContaining([
          'AutoCAD',
          'MS Office',
          'FoxPro',
          'Quick Learner',
        ]),
      );
      expect(JSON.stringify(parsed.skills)).not.toContain(
        'instrumentation installation',
      );
      expect(JSON.stringify(parsed.skills)).not.toContain('Example Plant');
    });
  });

  describe('underscore dividers used as heading rules', () => {
    const parsed = parse('underscore-dividers.txt');

    it('never lets the divider into the about text', () => {
      expect(parsed.about).toBeDefined();
      expect(parsed.about).toContain('Staff engineer');
      expect(parsed.about).not.toContain('___');
    });

    it('reads the pipe-split role instead of minting a fake org', () => {
      expect(parsed.experience).toHaveLength(1);
      expect(parsed.experience[0]).toMatchObject({
        organisation: 'Example FinServ',
        title: 'Staff Engineer',
      });
    });
  });

  describe('an ALL-CAPS employer followed by an unwrapped date clause', () => {
    const parsed = parse('all-caps-employer.txt');

    it('reads the role even when the entry wraps mid-parenthesis', () => {
      expect(parsed.experience).toHaveLength(1);
      expect(parsed.experience[0]).toMatchObject({
        organisation: 'B.S. VENKATADRI INSTRUMENTATION MANPOWER SUPPLY',
        title: 'Instrumentation Supervisor',
        startYear: 2018,
        startMonth: 4,
        endYear: 2019,
        endMonth: 6,
      });
    });
  });

  describe('pipe-separated title / employer / city / dates', () => {
    const parsed = parse('title-org-city-pipe.txt');

    it('keeps the city out of the employer', () => {
      expect(parsed.experience).toHaveLength(1);
      expect(parsed.experience[0]).toMatchObject({
        organisation: 'Example Labs',
        title: 'Software Engineer',
        startYear: 2022,
      });
      expect(parsed.experience[0].organisation).not.toContain('Pune');
      expect(parsed.location).toBe('Pune, India');
    });
  });

  describe('organisation / city / dates, then title on the next line', () => {
    const parsed = parse('org-first-then-title.txt');

    it('takes the org from the header line, not the location', () => {
      expect(parsed.experience).toHaveLength(1);
      expect(parsed.experience[0]).toMatchObject({
        organisation: 'EXAMPLE SERVICES PVT LTD.',
        title: 'Junior Platform Engineer',
        startYear: 2020,
        startMonth: 11,
        endYear: 2023,
        endMonth: 10,
      });
    });
  });

  describe('freelance entry with no company, only a descriptor line', () => {
    const parsed = parse('freelance-no-company.txt');

    it('takes the descriptor line as the context, not the city', () => {
      expect(parsed.experience).toHaveLength(1);
      expect(parsed.experience[0]).toMatchObject({
        title: 'Freelance Software Engineer',
        organisation: 'Independent Consultant (Backend Engineering)',
        startYear: 2024,
        startMonth: 11,
      });
      expect(parsed.experience[0].organisation).not.toBe('Bangalore');
    });
  });

  describe('a resume with no dates anywhere', () => {
    const parsed = parse('missing-all-dates.txt');

    it('still reads the jobs and the schools', () => {
      expect(parsed.experience).toHaveLength(1);
      expect(parsed.experience[0]).toMatchObject({
        organisation: 'Example Systems',
        title: 'DevOps Engineer',
      });
      expect(parsed.experience[0].startYear).toBeUndefined();
      expect(parsed.experience[0].endYear).toBeUndefined();
      expect(parsed.education.length).toBeGreaterThanOrEqual(1);
    });
  });

  describe('a name and an email and nothing else', () => {
    const parsed = parse('only-name-and-email.txt');

    it('still reads identity, and invents nothing else', () => {
      expect(parsed.fullName).toBe('Animesh Bose');
      expect(parsed.email).toBe('animesh.bose@example.com');
      expect(parsed.education).toEqual([]);
      expect(parsed.experience).toEqual([]);
      expect(parsed.skills).toEqual([]);
      expect(parsed.languages).toEqual([]);
    });
  });

  describe('headings with nothing underneath them', () => {
    it('does not invent content', () => {
      const parsed = parse('headers-without-content.txt');
      expect(parsed.education).toEqual([]);
      expect(parsed.experience).toEqual([]);
      expect(parsed.skills).toEqual([]);
      expect(parsed.languages).toEqual([]);
    });
  });

  describe('dates written month-hyphen-year', () => {
    it('reads the wrapped December-to-March range', () => {
      const parsed = parse('hyphen-dates.txt');
      expect(parsed.experience).toHaveLength(1);
      expect(parsed.experience[0]).toMatchObject({
        organisation: 'Example Ltd',
        title: 'Service Engineer',
        startYear: 2014,
        startMonth: 12,
        endYear: 2017,
        endMonth: 3,
      });
      expect(parsed.education[0]).toMatchObject({ level: 'diploma' });
    });
  });

  describe('school lines split by wrapped superscripts (12 / th)', () => {
    it('rejoins the ordinal and parses both entries', () => {
      const parsed = parse('wrapped-ordinals.txt');
      expect(parsed.education).toHaveLength(2);
      expect(parsed.education[0]).toMatchObject({
        institution: 'Example Institute of Technology',
        level: 'bachelor',
      });
      expect(parsed.education[1]).toMatchObject({
        institution: 'Example Public School',
        level: 'school',
        grade: '80%',
      });
    });
  });

  describe('an employer written in quotes inside a prose entry', () => {
    it('keeps the employer verbatim', () => {
      const parsed = parse('quoted-organization.txt');
      expect(parsed.experience).toHaveLength(1);
      expect(parsed.experience[0]).toMatchObject({
        organisation: 'Chatur Alliance Plant (Ch-2A), ONGC (DAE)',
        title: 'ECIL Consultant Engineer',
        startMonth: 12,
        endYear: 2018,
      });
    });
  });

  describe('skills written behind labels (Programming: / Tools:)', () => {
    it('reads the lists and drops the labels', () => {
      const parsed = parse('labeled-skills.txt');
      expect(parsed.skills).toEqual(
        expect.arrayContaining(['Rust', 'Go', 'Python', 'Docker', 'Git']),
      );
      expect(parsed.skills).not.toContain('Programming');
      expect(parsed.skills).not.toContain('Tools');
    });
  });

  describe('bullet points that wrap to the next line', () => {
    it('keeps the wrapped list as whole skills', () => {
      const parsed = parse('wrapped-skill-bullets.txt');
      expect(parsed.skills).toContain('Snowflake');
      expect(parsed.skills).toContain('Cloud Data Pipelines');
      expect(parsed.skills).not.toContain('Data');
      expect(JSON.stringify(parsed.skills)).not.toContain('Snowflake.');
    });
  });

  describe('an objective with nothing else', () => {
    it('returns the summary and empty sections', () => {
      const parsed = parse('objective-only.txt');
      expect(parsed.about).toContain('Seeking a responsible');
      expect(parsed.education).toEqual([]);
      expect(parsed.experience).toEqual([]);
      expect(parsed.skills).toEqual([]);
    });
  });

  describe('a declaration block at the end of the resume', () => {
    it('is ignored like it is on every other resume', () => {
      const parsed = parse('declaration-end.txt');
      expect(parsed.about).toContain('Mechanical engineer');
      expect(parsed.experience[0]).toMatchObject({ title: 'HVAC Engineer' });
      expect(parsed.skills).toEqual([]);
    });
  });

  describe('a role written as "Presently working at ..."', () => {
    it('reads the role from prose', () => {
      const parsed = parse('presently-working.txt');
      expect(parsed.experience).toHaveLength(1);
      expect(parsed.experience[0].organisation).toBe('Example Systems');
      expect(parsed.experience[0].title).toContain('Integrator');
    });
  });

  describe('"Job Responsibilities:" inside an entry', () => {
    it('does not swallow the rest of the resume', () => {
      const parsed = parse('job-responsibilities-inline.txt');
      expect(parsed.experience).toHaveLength(1);
      expect(parsed.experience[0]).toMatchObject({
        organisation: 'Example Systems',
        title: 'Application Engineer',
      });
    });
  });

  describe('a heading glued to the end of the previous sentence', () => {
    it('splits at the period and reads the next section', () => {
      const parsed = parse('glued-heading-line.txt');
      expect(parsed.skills).toEqual(
        expect.arrayContaining(['MS Office', 'C', 'MATLAB']),
      );
      expect(parsed.about).toContain('Engineer');
    });
  });

  describe('education lines that open with their own year', () => {
    it('parses both school entries and drops the year from the degree', () => {
      const parsed = parse('year-label-education.txt');
      expect(parsed.education).toHaveLength(2);
      expect(parsed.education[1]).toMatchObject({
        institution: 'Example Public School',
        level: 'higher_secondary',
        grade: '70%',
      });
    });
  });

  describe('a date range that ends before it starts', () => {
    it('keeps the start and drops the end', () => {
      const parsed = parse('reversed-dates.txt');
      expect(parsed.experience).toHaveLength(1);
      expect(parsed.experience[0]).toMatchObject({
        startYear: 2022,
        startMonth: 9,
      });
      expect(parsed.experience[0].endYear).toBeUndefined();
    });
  });

  describe('school names written in ALL CAPS', () => {
    it('reads them without guessing an address', () => {
      const parsed = parse('caps-school-names.txt');
      expect(parsed.education).toHaveLength(2);
      expect(parsed.education[0].institution).toBe(
        'EXAMPLE INSTITUTE OF ENGINEERING',
      );
      expect(parsed.education[1].level).toBe('higher_secondary');
    });
  });

  describe('three school entries in one resume', () => {
    it('reads all three in order', () => {
      const parsed = parse('three-education-entries.txt');
      expect(parsed.education.map((e) => e.level)).toEqual([
        'bachelor',
        'higher_secondary',
        'master',
      ]);
      expect(parsed.education[0].startYear).toBe(2012);
      expect(parsed.education[2].startYear).toBe(2017);
    });
  });

  describe('skills written with parameter groups in parentheses', () => {
    it('does not split inside the parentheses', () => {
      const parsed = parse('paren-skills.txt');
      expect(parsed.skills).toEqual(
        expect.arrayContaining([
          'AWS (EC2, S3, IAM)',
          'Docker',
          'CI/CD Pipelines (GitHub Actions)',
        ]),
      );
    });
  });

  describe('skills ending in full stops', () => {
    it('drops the punctuation without dropping the skill', () => {
      const parsed = parse('trailing-periods-skills.txt');
      expect(parsed.skills).toEqual(['Python', 'Docker']);
    });
  });

  describe('the same skill written in every case', () => {
    it('keeps the first occurrence only', () => {
      const parsed = parse('duplicate-skills.txt');
      expect(parsed.skills).toEqual(['Python', 'Go', 'Golang']);
    });
  });

  describe('a giant skills list', () => {
    it('caps the reported skills at the upload limit', () => {
      const parsed = parse('overlong-skills.txt');
      expect(parsed.skills.length).toBeLessThanOrEqual(
        RESUME_LIMITS.SKILLS_PARSED_MAX,
      );
      expect(parsed.skills).toContain('Skill0');
    });
  });

  describe('prose with no resume structure at all', () => {
    it('reports nothing rather than inventing a resume', () => {
      const parsed = parse('random-prose.txt');
      expect(parsed.education).toEqual([]);
      expect(parsed.experience).toEqual([]);
      expect(parsed.skills).toEqual([]);
      expect(parsed.languages).toEqual([]);
    });
  });

  describe('an empty file', () => {
    it('returns the empty shape, never an exception', () => {
      const parsed = parse('empty-text.txt');
      expect(parsed).toEqual({
        education: [],
        experience: [],
        skills: [],
        languages: [],
      });
    });
  });
});
