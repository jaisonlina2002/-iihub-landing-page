import { getProfileSetup, saveProfileStep, uploadResume } from './profileSetup';
import { applyResumeToProfile, reviewResume } from '../applyResume';

describe('resume upload request', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    jest.useRealTimers();
    global.fetch = originalFetch;
  });

  describe('profile background identifiers', () => {
    const originalFetch = global.fetch;
    afterEach(() => { global.fetch = originalFetch; });

    it('round-trips saved education and employment identifiers when saving', async () => {
      const response = {
        education: [{ id: 'education-id', institution: 'College', level: 'bachelor' }],
        experience: [{ id: 'employment-id', organisation: 'Acme', title: 'Engineer' }],
      };
      const fetchMock = jest.fn().mockResolvedValue({ ok: true, json: async () => response });
      global.fetch = fetchMock;
      const setup = await getProfileSetup();
      await saveProfileStep(2, { education: setup.education, experience: setup.experience });
      const body = JSON.parse(fetchMock.mock.calls[1][1].body);
      expect(body.preserveIds).toBe(true);
      expect(body.education[0].id).toBe('education-id');
      expect(body.experience[0].id).toBe('employment-id');
    });
  });

  it('aborts a stalled upload and explains that it may have completed', async () => {
    jest.useFakeTimers();
    global.fetch = jest.fn((_url, init) => new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
    }));
    const request = uploadResume(new File(['resume'], 'cv.txt'));
    const result = expect(request).rejects.toThrow('Check your saved resume before trying again');
    await jest.advanceTimersByTimeAsync(45_000);
    await result;
  });

  it('preserves server error messages and clears its timer', async () => {
    jest.useFakeTimers();
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 400,
      json: async () => ({ message: 'That file contains content this service will not accept.' }),
    } as Response);
    await expect(uploadResume(new File(['resume'], 'cv.pdf'))).rejects.toThrow(
      'That file contains content this service will not accept.',
    );
    expect(jest.getTimerCount()).toBe(0);
  });

  it('also times out while waiting for the response body', async () => {
    jest.useFakeTimers();
    global.fetch = jest.fn(async (_url, init) => ({
      ok: true,
      json: () => new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
      }),
    } as Response));
    const request = uploadResume(new File(['resume'], 'cv.txt'));
    const result = expect(request).rejects.toThrow('Check your saved resume before trying again');
    await jest.advanceTimersByTimeAsync(45_000);
    await result;
  });

  it('reports processor unavailability without exposing the server error', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 503,
      json: async () => ({ message: 'internal processor detail' }),
    } as Response);
    await expect(uploadResume(new File(['resume'], 'cv.txt'))).rejects.toThrow(
      'Resume processing is temporarily unavailable. Please try again later.',
    );
  });

  it.each(['cv.docx', 'cv.txt'])('posts %s as a multipart resume', async (name) => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true, json: async () => ({ education: [], experience: [], skills: [], languages: [], file: {} }),
    });
    global.fetch = fetchMock;
    const file = new File(['synthetic resume'], name);
    await uploadResume(file);
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/profile/resume');
    expect(options.method).toBe('POST');
    expect(options.credentials).toBe('include');
    expect(options.body.get('resume')).toBe(file);
    expect(options.headers).not.toHaveProperty('Content-Type');
  });

  const completeProfile = {
    username: 'test', personas: [], certifications: [], dateOfBirth: null, avatarUrl: null, coverUrl: null,
    location: null, about: null, linkedin: null, portfolio: null,
    education: [], experience: [], skills: [], languages: [],
  };
  it.each([
    null,
    {},
    { ...completeProfile, skills: undefined },
    { ...completeProfile, languages: [null] },
    { ...completeProfile, education: [{ institution: 'College', level: 'bachelor' }] },
  ])('refuses incomplete profile data before reviewing suggestions', async (response) => {
    global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => response });
    await expect(reviewResume({ education: [], experience: [], skills: ['Go'], languages: [] }))
      .rejects.toThrow('Could not read');
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it('treats a malformed save response as unconfirmed', async () => {
    global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => null });
    await expect(saveProfileStep(1, { location: 'Chennai' }, { requireComplete: true }))
      .rejects.toThrow('Could not read your profile');
  });

  it('bounds profile review and approved-save requests', async () => {
    jest.useFakeTimers();
    global.fetch = jest.fn((_url, init) => new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
    }));
    const read = getProfileSetup({ timeoutMs: 15_000, requireComplete: true });
    const readResult = expect(read).rejects.toThrow('Reading your profile took too long');
    await jest.advanceTimersByTimeAsync(15_000);
    await readResult;

    const save = saveProfileStep(1, { location: 'Chennai' }, { timeoutMs: 30_000, requireComplete: true });
    const saveResult = expect(save).rejects.toThrow('Refresh suggestions before trying again');
    await jest.advanceTimersByTimeAsync(30_000);
    await saveResult;
    expect(jest.getTimerCount()).toBe(0);
  });

  it('preserves existing education and job IDs after an approved append and mocked reload', async () => {
    const initial = {
      ...completeProfile,
      skills: ['Python'], languages: [],
      education: [{ id: 'existing-edu', institution: 'Old College', level: 'bachelor', startYear: 2018 }],
      experience: [{
        id: 'existing-job', organisation: 'Old Employer', title: 'Engineer',
        startYear: 2020, projects: [{ projectName: 'Existing project' }],
      }],
    };
    const after = {
      ...initial,
      education: [...initial.education, { id: 'new-edu', institution: 'New College', level: 'master', startYear: 2022 }],
      experience: [...initial.experience, { id: 'new-job', organisation: 'New Employer', title: 'Analyst', startYear: 2023, projects: [] }],
    };
    const response = (data: unknown) => ({ ok: true, json: async () => data });
    const fetchMock = jest.fn()
      .mockResolvedValueOnce(response(initial))
      .mockResolvedValueOnce(response(initial))
      .mockResolvedValueOnce(response(initial))
      .mockResolvedValueOnce(response(after))
      .mockResolvedValueOnce(response(after));
    global.fetch = fetchMock;
    const before = await getProfileSetup();
    const parsed = {
      education: [{ institution: 'New College', level: 'master', startYear: 2022 }],
      experience: [{ organisation: 'New Employer', title: 'Analyst', startYear: 2023 }],
      skills: [], languages: [],
    };
    const review = await reviewResume(parsed);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await applyResumeToProfile(parsed, review);
    const body = JSON.parse(fetchMock.mock.calls[3][1].body);
    expect(body).toMatchObject({ preserveIds: true, appendOnly: true });
    expect(body.education).toHaveLength(1);
    expect(body.experience).toHaveLength(1);
    expect(body.education[0]).not.toHaveProperty('id');
    expect(body.experience[0]).not.toHaveProperty('id');
    const reloaded = await getProfileSetup();
    expect(reloaded.education[0]).toEqual(before.education[0]);
    expect(reloaded.experience[0]).toEqual(before.experience[0]);
    expect(reloaded.education.map((entry) => entry.id)).toEqual(['existing-edu', 'new-edu']);
    expect(reloaded.experience.map((entry) => entry.id)).toEqual(['existing-job', 'new-job']);
  });
});
