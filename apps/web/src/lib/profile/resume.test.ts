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

describe('mergeResume never overwrites what the person typed', () => {
  const typed: ProfileDraft = {
    location: 'Kochi',
    about: 'My own words.',
    linkedin: 'https://linkedin.com/in/mine',
    portfolio: '',
    skills: ['Go'],
    languages: [{ name: 'Tamil', level: 'Native' }],
    education: [
      {
        ...emptyEducation(),
        institution: 'Anna University',
        level: 'Bachelor',
        start: { month: '', year: '2018' },
      },
    ],
    experience: [
      {
        ...emptyExperience(),
        organisation: 'Acme Labs',
        jobTitle: 'Robotics Engineer',
      },
    ],
  };
  const { next, filled } = mergeResume(typed, PARSED);

  it('keeps single fields that already have a value', () => {
    expect(next.location).toBe('Kochi');
    expect(next.about).toBe('My own words.');
    expect(next.linkedin).toBe('https://linkedin.com/in/mine');
    expect(next.portfolio).toBe('https://github.com/priya'); // was empty
    expect(filled.details).toBe(1);
  });

  it('adds to the lists and skips duplicates', () => {
    expect(next.skills).toEqual(['Go', 'Python', 'ROS']);
    expect(next.languages.map((l) => l.name)).toEqual(['Tamil', 'English']);
    // Anna University (same start year) is already there; IIT is new.
    expect(next.education.map((e) => e.institution)).toEqual([
      'Anna University',
      'Indian Institute of Technology Madras',
    ]);
    // Acme Labs / Robotics Engineer is already there; Globex is new.
    expect(next.experience.map((e) => e.organisation)).toEqual([
      'Acme Labs',
      'Globex',
    ]);
    expect(filled).toMatchObject({
      education: 1,
      experience: 1,
      skills: 2,
      languages: 1,
    });
  });

  it('keeps the typed entries untouched and first', () => {
    expect(next.education[0]).toBe(typed.education[0]);
    expect(next.experience[0]).toBe(typed.experience[0]);
  });

  it('does not change the object it was given', () => {
    expect(typed.skills).toEqual(['Go']);
    expect(typed.education).toHaveLength(1);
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
