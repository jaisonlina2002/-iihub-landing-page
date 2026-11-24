import type { ParsedResume } from './api/profileSetup';
import { applyResumeToProfile, reviewResume } from './applyResume';

jest.mock('./api/profileSetup', () => ({
  getProfileSetup: jest.fn(),
  saveProfileStep: jest.fn(),
}));

const getProfileSetup = jest.requireMock('./api/profileSetup').getProfileSetup as jest.Mock;
const saveProfileStep = jest.requireMock('./api/profileSetup').saveProfileStep as jest.Mock;

async function applyReviewed(parsed: ParsedResume) {
  const review = await reviewResume(parsed);
  return applyResumeToProfile(parsed, review);
}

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

/** What step 2 receives: only the new entries. */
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

  it('saves only selected suggestions without clearing existing profile data', async () => {
    getProfileSetup.mockResolvedValue({
      location: '', about: '', linkedin: '', portfolio: '', personas: [],
      education: [], experience: [], skills: ['Existing'], languages: [],
    });
    const review = await reviewResume(RESUME_A);
    await applyResumeToProfile(RESUME_A, review, new Set(['details:0', 'education:0', 'skills:0']));

    expect(saveProfileStep).toHaveBeenCalledWith(1, { about: RESUME_A.about }, expect.anything());
    expect(step2Payload().education).toEqual([]);
    expect(step2Payload().experience).toHaveLength(1);
    expect(step3Payload().skills).toEqual(['Existing', 'ROS']);
  });

  it('saves edited suggestions while checking the original review against the current profile', async () => {
    getProfileSetup.mockResolvedValue({
      location: '', about: '', linkedin: '', portfolio: '', personas: [],
      education: [], experience: [], skills: ['Existing'], languages: [],
    });
    const review = await reviewResume(RESUME_A);
    const edited = {
      ...review,
      education: [{ ...review.education[0], institution: 'Corrected university' }],
      experience: [{ ...review.experience[0], jobTitle: 'Corrected title' }],
      skills: ['Rust', review.skills[1]],
    };
    await applyResumeToProfile(RESUME_A, review, new Set(), edited);
    expect(step2Payload().education[0]).toMatchObject({ institution: 'Corrected university' });
    expect(step2Payload().experience[0]).toMatchObject({ jobTitle: 'Corrected title' });
    expect(step3Payload().skills).toEqual(['Existing', 'Rust', 'ROS']);
  });

  it('rejects invalid and duplicate edits before any profile writes', async () => {
    getProfileSetup.mockResolvedValue({
      location: '', about: '', linkedin: '', portfolio: '', personas: [],
      education: [], experience: [], skills: ['Existing'], languages: [],
    });
    const review = await reviewResume(RESUME_A);
    await expect(applyResumeToProfile(RESUME_A, review, new Set(), {
      ...review, education: [{ ...review.education[0], institution: '' }],
    })).rejects.toThrow('education');
    await expect(applyResumeToProfile(RESUME_A, review, new Set(), {
      ...review, skills: [' existing ', review.skills[1]],
    })).rejects.toThrow('duplicate');
    await expect(applyResumeToProfile(RESUME_A, review, new Set(), {
      ...review, experience: [{ ...review.experience[0], start: { year: '2024', month: '13' } }],
    })).rejects.toThrow('work');
    expect(saveProfileStep).not.toHaveBeenCalled();
  });

  it('rejects an edited entry that matches an existing entry even with extra spaces', async () => {
    const savedEducation = {
      institution: 'Existing University', level: 'Bachelor', degree: '', grade: '',
      start: { year: '2022', month: '' }, end: { year: '', month: '' }, current: true,
    };
    getProfileSetup.mockResolvedValue({
      location: '', about: '', linkedin: '', portfolio: '', personas: [],
      education: [savedEducation], experience: [], skills: [], languages: [],
    });
    const review = await reviewResume(RESUME_A);
    await expect(applyResumeToProfile(RESUME_A, review, new Set(), {
      ...review,
      education: [{ ...review.education[0], institution: ' Existing   University ' }],
    })).rejects.toThrow('duplicate');
    expect(saveProfileStep).not.toHaveBeenCalled();
  });

  it('makes no writes when every suggestion is deselected', async () => {
    getProfileSetup.mockResolvedValue({
      location: '', about: '', linkedin: '', portfolio: '', personas: [],
      education: [], experience: [], skills: [], languages: [],
    });
    const review = await reviewResume(RESUME_A);
    const deselected = new Set(
      Object.entries(review).flatMap(([kind, items]) => items.map((_: unknown, index: number) => `${kind}:${index}`)),
    );
    expect(await applyResumeToProfile(RESUME_A, review, deselected)).toEqual({ added: null, failed: [] });
    expect(saveProfileStep).not.toHaveBeenCalled();
  });

  it('adds new resume details while retaining existing profile fields', async () => {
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

    const result = await applyReviewed(RESUME_B);

    expect(saveProfileStep).toHaveBeenCalledTimes(2);
    expect(saveProfileStep.mock.calls.some(([step]) => step === 1)).toBe(false);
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
    expect(saveProfileStep).toHaveBeenCalledWith(2, expect.objectContaining({ appendOnly: true }), expect.objectContaining({ timeoutMs: 30_000 }));
    expect(step3Payload().skills).toEqual(['Python', 'ROS', 'Go']);
    expect(step3Payload().languages).toEqual([{ name: 'English', level: 'Fluent' }, { name: 'Hindi', level: 'Fluent' }]);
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
    await applyReviewed(RESUME_A);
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
    await applyReviewed(RESUME_A);

    expect(saveProfileStep).not.toHaveBeenCalled();
  });

  it('does not save or clear sections when the new resume lists nothing', async () => {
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

    const result = await applyReviewed(EMPTY_RESUME);

    expect(saveProfileStep).not.toHaveBeenCalled();
    expect(result.added).toBeNull();
    expect(result.failed).toEqual([]);
  });

  it('does not rewrite education and work when only skills are suggested', async () => {
    getProfileSetup.mockResolvedValue({
      location: '', about: '', linkedin: '', portfolio: '', personas: [],
      education: [{ institution: 'College', level: 'Bachelor', degree: '', grade: '', start: { month: '', year: '' }, end: { month: '', year: '' }, current: false }],
      experience: [], skills: ['Python'], languages: [],
    });
    await applyReviewed({ education: [], experience: [], skills: ['Go'], languages: [] });
    expect(saveProfileStep.mock.calls.map(([step]) => step)).toEqual([3]);
    expect(step3Payload().skills).toEqual(['Python', 'Go']);
    expect(saveProfileStep.mock.calls[0][1]).not.toHaveProperty('linkedin');
    expect(saveProfileStep.mock.calls[0][1]).not.toHaveProperty('portfolio');
    expect(saveProfileStep.mock.calls[0][1]).not.toHaveProperty('languages');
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

    const result = await applyReviewed(RESUME_A);

    expect(result.failed).toContain('education and work');
    expect(saveProfileStep).toHaveBeenCalledWith(3, expect.any(Object), expect.objectContaining({ timeoutMs: 30_000 }));
  });

  it('refuses to save when suggestions changed after review', async () => {
    const saved = {
      location: '', about: '', linkedin: '', portfolio: '', personas: [],
      education: [], experience: [], skills: [], languages: [],
    };
    getProfileSetup.mockResolvedValue(saved);
    const review = await reviewResume(RESUME_A);
    getProfileSetup.mockResolvedValue({ ...saved, location: 'Existing' });
    await expect(applyResumeToProfile(RESUME_A, review)).rejects.toThrow('Review the suggestions again');
    expect(saveProfileStep).not.toHaveBeenCalled();
  });
});
