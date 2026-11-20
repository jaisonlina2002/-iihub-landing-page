import type { ParsedResume } from '../api/profileSetup';
import { emptyEducation, emptyExperience } from './entries';
import { describeFilled, mergeResume, type ProfileDraft } from './resume';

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

describe('mergeResume replaces what an earlier resume filled', () => {
  const second: ParsedResume = {
    education: [{ institution: 'IIT Bombay', level: 'master', startYear: 2020 }],
    experience: [{ organisation: 'Initech', title: 'Analyst', startYear: 2023 }],
    skills: ['Go'],
    languages: [{ name: 'Hindi', level: 'Fluent' }],
  };

  it('keeps only the new resume lists, with no old rows', () => {
    const first = mergeResume(empty(), PARSED).next;
    const { next } = mergeResume(first, second);
    expect(next.skills).toEqual(['Go']);
    expect(next.languages.map((l) => l.name)).toEqual(['Hindi']);
    expect(next.education.map((e) => e.institution)).toEqual(['IIT Bombay']);
    expect(next.experience.map((e) => e.organisation)).toEqual(['Initech']);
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
});

describe('mergeResume limits and an empty resume', () => {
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
