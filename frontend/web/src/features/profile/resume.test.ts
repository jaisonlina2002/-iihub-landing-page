import type { ParsedResume } from './api/profileSetup';
import { emptyEducation, emptyExperience } from './entries';
import { describeFilled, mergeResume, RESUME_MAX_BYTES, validateResumeFile, type ProfileDraft } from './resume';

describe('resume file validation', () => {
  const zip = new Uint8Array([0x50, 0x4b, 0x03, 0x04]);

  it('accepts matching signatures and rejects mismatched MIME types', async () => {
    expect(await validateResumeFile(new File([zip], 'cv.docx', {
      type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    }))).toBeNull();
    expect(await validateResumeFile(new File(['%PDF-1.7'], 'cv.pdf', { type: 'application/pdf' }))).toBeNull();
    expect(await validateResumeFile(new File([zip], 'cv.docx', { type: 'image/png' })))
      .toMatch(/type does not match/);
    expect(await validateResumeFile(new File(['%PDF-1.7'], 'cv.docx')))
      .toMatch(/content does not match/);
  });

  it('rejects empty and oversized files', async () => {
    expect(await validateResumeFile(new File([], 'cv.docx'))).toMatch(/empty/);
    expect(await validateResumeFile(new File([new Uint8Array(RESUME_MAX_BYTES + 1)], 'cv.docx')))
      .toMatch(/larger than 5 MB/);
  });
});

const empty = (): ProfileDraft => ({
  location: '',
  about: '',
  linkedin: '',
  portfolio: '',
  skills: [],
  languages: [],
  education: [emptyEducation()],
  experience: [emptyExperience()],
});

const PARSED: ParsedResume = {
  location: 'Chennai, Tamil Nadu',
  about: 'Robotics researcher.',
  linkedin: 'https://linkedin.com/in/priya',
  portfolio: 'https://github.com/priya',
  education: [
    {
      institution: 'Indian Institute of Technology Madras',
      level: 'master',
      degree: 'M.Tech in Robotics',
      startYear: 2022,
      startMonth: 8,
      endYear: 2024,
      endMonth: 5,
      grade: '9.1 CGPA',
    },
    {
      institution: 'Anna University',
      level: 'bachelor',
      startYear: 2018,
      endYear: 2022,
    },
  ],
  experience: [
    {
      organisation: 'Acme Labs',
      title: 'Robotics Engineer',
      startYear: 2024,
      startMonth: 6,
    },
    {
      organisation: 'Globex',
      title: 'Intern',
      startYear: 2021,
      startMonth: 5,
      endYear: 2021,
      endMonth: 8,
    },
  ],
  skills: ['Python', 'ROS'],
  languages: [{ name: 'English', level: 'Fluent' }],
};

describe('mergeResume into an empty form', () => {
  const { next, filled, total } = mergeResume(empty(), PARSED);

  it('fills the single fields', () => {
    expect(next.location).toBe('Chennai, Tamil Nadu');
    expect(next.about).toBe('Robotics researcher.');
    expect(next.linkedin).toBe('https://linkedin.com/in/priya');
    expect(next.portfolio).toBe('https://github.com/priya');
  });

  it('makes one entry per education and job, replacing the blank starter row', () => {
    expect(next.education).toHaveLength(2);
    expect(next.education[0]).toMatchObject({
      institution: 'Indian Institute of Technology Madras',
      level: 'Master',
      degree: 'M.Tech in Robotics',
      grade: '9.1 CGPA',
      start: { month: '8', year: '2022' },
      end: { month: '5', year: '2024' },
      current: false,
    });
    expect(next.education[1].start).toEqual({ month: '', year: '2018' });

    expect(next.experience).toHaveLength(2);
    expect(next.experience[0]).toMatchObject({
      jobTitle: 'Robotics Engineer',
      organisation: 'Acme Labs',
      start: { month: '6', year: '2024' },
      current: true,
    });
    expect(next.experience[1].current).toBe(false);
  });

  it('counts what it filled', () => {
    expect(filled).toEqual({
      education: 2,
      experience: 2,
      skills: 2,
      languages: 1,
      details: 4,
    });
    expect(total).toBe(11);
    expect(describeFilled(filled)).toBe(
      '2 education entries, 2 jobs, 2 skills, 1 language, 4 profile details',
    );
  });
});

describe('mergeResume preserves existing profile information', () => {
  const second: ParsedResume = {
    education: [{ institution: 'IIT Bombay', level: 'master', startYear: 2020 }],
    experience: [{ organisation: 'Initech', title: 'Analyst', startYear: 2023 }],
    skills: ['Go'],
    languages: [{ name: 'Hindi', level: 'Fluent' }],
  };

  it('appends new suggestions without replacing existing entries', () => {
    const first = mergeResume(empty(), PARSED).next;
    const { next } = mergeResume(first, second);
    expect(next.skills).toEqual(['Python', 'ROS', 'Go']);
    expect(next.languages.map((l) => l.name)).toEqual(['English', 'Hindi']);
    expect(next.education.map((e) => e.institution)).toEqual(['Indian Institute of Technology Madras', 'Anna University', 'IIT Bombay']);
    expect(next.experience.map((e) => e.organisation)).toEqual(['Acme Labs', 'Globex', 'Initech']);
  });

  it('is idempotent when the same resume is uploaded again', () => {
    const first = mergeResume(empty(), PARSED).next;
    expect(mergeResume(first, PARSED).next).toEqual(first);
  });

  it('drops a section the resume lists twice', () => {
    const { next } = mergeResume(empty(), {
      ...second,
      skills: ['Go', 'go', ' GO '],
    });
    expect(next.skills).toEqual(['Go']);
  });

  it('does not change the object it was given', () => {
    const first = mergeResume(empty(), PARSED).next;
    mergeResume(first, second);
    expect(first.skills).toEqual(['Python', 'ROS']);
  });

  it('preserves existing fields, page links, projects and identifiers on partial and empty parses', () => {
    const education = {
      ...emptyEducation(), id: 'education-id', institution: 'College', level: 'Bachelor',
      page: { kind: 'institution' as const, id: 'page-id', name: 'College', slug: null },
    };
    const experience = {
      ...emptyExperience(), id: 'experience-id', organisation: 'Acme', jobTitle: 'Engineer',
      projects: [{ projectName: 'Project', projectRole: '', techStack: '', projectDescription: '', projectUrl: '', githubUrl: '' }],
    };
    const start = { ...empty(), location: 'Existing', education: [education], experience: [experience], skills: ['Python'] };
    const partial = { ...second, location: 'New', education: [], experience: [] };
    const result = mergeResume(start, partial);
    expect(result.next.location).toBe('Existing');
    expect(result.next.education).toEqual([education]);
    expect(result.next.experience).toEqual([experience]);
    expect(result.next.skills).toEqual(['Python', 'Go']);
    expect(mergeResume(start, { education: [], experience: [], skills: [], languages: [] }).next).toEqual(start);
  });
});

describe('mergeResume limits and an empty resume', () => {
  it('does not add incomplete or invalid education and work suggestions', () => {
    const start = empty();
    const result = mergeResume(start, {
      education: [
        { institution: 'College', level: '' },
        { institution: 'Other', level: 'unknown' },
        { institution: 'Valid', level: 'bachelor', startYear: 1900 },
      ],
      experience: [
        { organisation: 'Acme', title: '' },
        { organisation: '', title: 'Engineer' },
      ],
      skills: [], languages: [],
    });
    expect(result.next.education).toEqual(start.education);
    expect(result.next.experience).toEqual(start.experience);
    expect(result.total).toBe(0);
  });

  it('stops at the profile limits', () => {
    const many: ParsedResume = {
      education: [],
      experience: [],
      skills: Array.from({ length: 50 }, (_, i) => `S${i}`),
      languages: [],
    };
    expect(mergeResume(empty(), many).next.skills).toHaveLength(30);
  });

  it('reports 0 filled when the resume has nothing new', () => {
    const result = mergeResume(empty(), {
      education: [],
      experience: [],
      skills: [],
      languages: [],
    });
    expect(result.total).toBe(0);
    expect(describeFilled(result.filled)).toBe('');
  });
});
