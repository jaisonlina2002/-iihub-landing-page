import type { ParsedResume } from '../api/profileSetup';
import { applyResumeToProfile } from './applyResume';

jest.mock('../api/profileSetup', () => ({
  getProfileSetup: jest.fn(),
  saveProfileStep: jest.fn(),
}));

const getProfileSetup = jest.requireMock('../api/profileSetup').getProfileSetup as jest.Mock;
const saveProfileStep = jest.requireMock('../api/profileSetup').saveProfileStep as jest.Mock;

const RESUME_A: ParsedResume = {
  location: 'Chennai, Tamil Nadu',
  about: 'Robotics researcher.',
  education: [
    {
      institution: 'Indian Institute of Technology Madras',
      level: 'master',
      degree: 'M.Tech in Robotics',
      startYear: 2022,
      endYear: 2024,
    },
  ],
  experience: [
    { organisation: 'Acme Labs', title: 'Robotics Engineer', startYear: 2024 },
  ],
  skills: ['Python', 'ROS'],
  languages: [{ name: 'English', level: 'Fluent' }],
};

const RESUME_B: ParsedResume = {
  location: 'Mumbai',
  education: [
    { institution: 'IIT Bombay', level: 'bachelor', startYear: 2020 },
  ],
  experience: [
    { organisation: 'Initech', title: 'Analyst', startYear: 2023 },
  ],
  skills: ['Go'],
  languages: [{ name: 'Hindi', level: 'Fluent' }],
};

const EMPTY_RESUME: ParsedResume = { education: [], experience: [], skills: [], languages: [] };

/** What step 2 receives: the whole current list, mapped back to the API shape. */
function step2Payload() {
  const call = saveProfileStep.mock.calls.find(([step]) => step === 2);
  return call?.[1] as {
    education: Array<Record<string, unknown>>;
    experience: Array<Record<string, unknown>>;
  };
}
function step3Payload() {
  const call = saveProfileStep.mock.calls.find(([step]) => step === 3);
  return call?.[1] as {
    skills: string[];
    languages: Array<{ name: string; level: string }>;
    linkedin: string;
    portfolio: string;
  };
}

describe('applyResumeToProfile', () => {
  beforeEach(() => {
    getProfileSetup.mockReset();
    saveProfileStep.mockReset();
    saveProfileStep.mockResolvedValue({});
  });

  it('replaces the saved resume-derived sections with the new resume only', async () => {
    // The saved profile looks as if RESUME_A had just been applied to it.
    getProfileSetup.mockResolvedValue({
      location: RESUME_A.location,
      about: RESUME_A.about,
      linkedin: '',
      portfolio: '',
      skills: RESUME_A.skills,
      languages: RESUME_A.languages,
      education: [
        {
          institution: 'Indian Institute of Technology Madras',
          level: 'Master',
          degree: 'M.Tech in Robotics',
          grade: '',
          start: { month: '', year: '2022' },
          end: { month: '', year: '2024' },
          current: false,
        },
      ],
      experience: [
        {
          organisation: 'Acme Labs',
          jobTitle: 'Robotics Engineer',
          start: { month: '', year: '2024' },
          end: { month: '', year: '' },
          current: true,
        },
      ],
      personas: ['Researcher'],
    });

    const result = await applyResumeToProfile(RESUME_B);

    expect(saveProfileStep).toHaveBeenCalledTimes(3);
    // Step 1: location was replaced by the new resume's value.
    expect(saveProfileStep).toHaveBeenCalledWith(1, {
      location: 'Mumbai',
      about: 'Robotics researcher.',
      personas: ['Researcher'],
    });
    // ONLY resume B remains; no trace of resume A.
    expect(step2Payload().education).toEqual([
      expect.objectContaining({
        institution: 'IIT Bombay',
        level: 'Bachelor',
        start: { month: '', year: '2020' },
      }),
    ]);
    expect(step2Payload().experience).toEqual([
      expect.objectContaining({
        organisation: 'Initech',
        jobTitle: 'Analyst',
        start: { month: '', year: '2023' },
      }),
    ]);
    expect(step3Payload().skills).toEqual(['Go']);
    expect(step3Payload().languages).toEqual([{ name: 'Hindi', level: 'Fluent' }]);
    expect(result.failed).toEqual([]);
  });

  it('is idempotent: the same resume applied twice sends the same payload', async () => {
    const emptySaved = {
      location: '',
      about: '',
      linkedin: '',
      portfolio: '',
      skills: [],
      languages: [],
      education: [],
      experience: [],
      personas: [],
    };
    getProfileSetup.mockResolvedValue(emptySaved);
    await applyResumeToProfile(RESUME_A);
    const first = saveProfileStep.mock.calls
      .filter(([step]) => step !== 1)
      .map((args) => JSON.stringify(args));

    // The profile now holds exactly what RESUME_A produced.
    getProfileSetup.mockResolvedValue({
      ...emptySaved,
      location: 'Chennai, Tamil Nadu',
      about: 'Robotics researcher.',
      skills: RESUME_A.skills,
      languages: RESUME_A.languages,
      education: [
        {
          institution: 'Indian Institute of Technology Madras',
          level: 'Master',
          degree: 'M.Tech in Robotics',
          grade: '',
          start: { month: '', year: '2022' },
          end: { month: '', year: '2024' },
          current: false,
        },
      ],
      experience: [
        {
          organisation: 'Acme Labs',
          jobTitle: 'Robotics Engineer',
          start: { month: '6', year: '2024' },
          end: { month: '', year: '' },
          current: true,
        },
      ],
    });
    saveProfileStep.mockClear();
    await applyResumeToProfile(RESUME_A);

    const secondCalls = saveProfileStep.mock.calls.map((args) => JSON.stringify(args));
    // The saved profile already holds exactly what RESUME_A produces, so no
    // step 1 (nothing changed) goes out, and the two list steps go out with
    // the same data as the first apply: no rows are doubled.
    expect(saveProfileStep.mock.calls.some(([step]) => step === 1)).toBe(false);
    expect(secondCalls).toEqual(first);
  });

  it('clears the resume-derived sections when the new resume lists nothing', async () => {
    getProfileSetup.mockResolvedValue({
      location: 'Chennai, Tamil Nadu',
      about: 'Robotics researcher.',
      linkedin: '',
      portfolio: '',
      skills: RESUME_A.skills,
      languages: RESUME_A.languages,
      education: [
        {
          institution: 'Indian Institute of Technology Madras',
          level: 'Master',
          degree: '',
          grade: '',
          start: { month: '', year: '2022' },
          end: { month: '', year: '2024' },
          current: false,
        },
      ],
      experience: [],
      personas: [],
    });

    const result = await applyResumeToProfile(EMPTY_RESUME);

    expect(step2Payload().education).toEqual([]);
    expect(step2Payload().experience).toEqual([]);
    expect(step3Payload().skills).toEqual([]);
    expect(result.added).toBeNull();
    expect(result.failed).toEqual([]);
  });

  it('reports a failed step but still tries the other steps', async () => {
    getProfileSetup.mockResolvedValue({
      location: '',
      about: '',
      linkedin: '',
      portfolio: '',
      skills: [],
      languages: [],
      education: [],
      experience: [],
      personas: [],
    });
    saveProfileStep.mockImplementation((step: number) =>
      step === 2 ? Promise.reject(new Error('db down')) : Promise.resolve({}),
    );

    const result = await applyResumeToProfile(RESUME_A);

    expect(result.failed).toContain('education and work');
    expect(saveProfileStep).toHaveBeenCalledWith(3, expect.any(Object));
  });
});
