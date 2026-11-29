import { API_BASE_URL } from '@/shared/api-client/client';

import { getProfileSetup, saveProfileStep, uploadResume } from './profileSetup';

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

  /** A stand-in XMLHttpRequest the test drives by hand. */
  class FakeXhr {
    static last: FakeXhr;
    method = ''; url = ''; withCredentials = false; timeout = 0; body: FormData | null = null;
    status = 0; responseText = '';
    headers: Record<string, string> = {};
    upload: { onload: null | (() => void) } = { onload: null };
    onload: null | (() => void) = null;
    onerror: null | (() => void) = null;
    ontimeout: null | (() => void) = null;
    onabort: null | (() => void) = null;
    constructor() { FakeXhr.last = this; }
    open(method: string, url: string) { this.method = method; this.url = url; }
    setRequestHeader(name: string, value: string) { this.headers[name] = value; }
    send(body: FormData) { this.body = body; }
    respond(status: number, body: unknown) {
      this.status = status;
      this.responseText = typeof body === 'string' ? body : JSON.stringify(body);
      this.upload.onload?.();
      this.onload?.();
    }
  }
  const originalXhr = global.XMLHttpRequest;
  beforeEach(() => { global.XMLHttpRequest = FakeXhr as unknown as typeof XMLHttpRequest; });
  afterEach(() => { global.XMLHttpRequest = originalXhr; });

  const savedProfile = {
    username: 'asha', personas: [], certifications: [], dateOfBirth: null, avatarUrl: null, coverUrl: null,
    location: 'Trichy', about: 'Analyst', linkedin: null, portfolio: null,
    education: [{ id: 'e1', institution: 'Thiagarajar College of Engineering', level: 'bachelor', degree: 'Bachelor of Technology', startYear: 2021, endYear: 2025 }],
    experience: [{ id: 'x1', organisation: 'VDart', title: 'Associate Data Analyst Intern', startYear: 2025, startMonth: 12, endYear: 2026, endMonth: 5 }],
    skills: ['SQL'], languages: [],
  };

  it.each(['cv.pdf', 'cv.docx'])('posts %s as a multipart resume with cookies and returns the saved profile', async (name) => {
    const file = new File(['synthetic resume'], name);
    const onUploaded = jest.fn();
    const request = uploadResume(file, { onUploaded });
    const xhr = FakeXhr.last;
    expect(xhr.method).toBe('POST');
    // The same backend origin as every other API call, never the web server.
    expect(xhr.url).toBe(`${API_BASE_URL}/api/profile/resume`);
    expect(xhr.withCredentials).toBe(true);
    expect(xhr.body?.get('resume')).toBe(file);
    expect(xhr.headers).not.toHaveProperty('Content-Type');
    xhr.respond(200, { education: [], experience: [], skills: [], languages: [], file: { fileName: name }, profile: savedProfile, applied: { experience: 1 } });
    const result = await request;
    expect(onUploaded).toHaveBeenCalledTimes(1);
    expect(result.profile.experience[0]).toMatchObject({ id: 'x1', organisation: 'VDart', jobTitle: 'Associate Data Analyst Intern' });
    expect(result.profile.education[0]).toMatchObject({ institution: 'Thiagarajar College of Engineering', level: 'Bachelor' });
  });

  it('preserves the server message for a refused file', async () => {
    const request = uploadResume(new File(['resume'], 'cv.pdf'));
    FakeXhr.last.respond(400, { message: "This file can't be uploaded. Try another one." });
    await expect(request).rejects.toThrow("This file can't be uploaded. Try another one.");
  });

  it('never reports success without a saved profile', async () => {
    const request = uploadResume(new File(['resume'], 'cv.pdf'));
    FakeXhr.last.respond(200, { education: [], experience: [], skills: [], languages: [], file: {} });
    await expect(request).rejects.toThrow('profile could not be confirmed');
  });

  it('says the profile could not be saved on a server error, without its detail', async () => {
    const request = uploadResume(new File(['resume'], 'cv.pdf'));
    FakeXhr.last.respond(500, { message: 'database detail' });
    await expect(request).rejects.toThrow('could not be saved to your profile');
  });

  it('reports processor unavailability without exposing the server error', async () => {
    const request = uploadResume(new File(['resume'], 'cv.txt'));
    FakeXhr.last.respond(503, { message: 'internal processor detail' });
    await expect(request).rejects.toThrow('Resume processing is temporarily unavailable. Please try again later.');
  });

  it('ends with a clear message on a timeout or a dropped connection', async () => {
    const slow = uploadResume(new File(['resume'], 'cv.pdf'));
    expect(FakeXhr.last.timeout).toBe(60_000);
    FakeXhr.last.ontimeout?.();
    await expect(slow).rejects.toThrow('took too long');
    const dropped = uploadResume(new File(['resume'], 'cv.pdf'));
    FakeXhr.last.onerror?.();
    await expect(dropped).rejects.toThrow('could not reach the server');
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
  ])('refuses incomplete profile data when a complete profile is required', async (response) => {
    global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => response });
    await expect(getProfileSetup({ requireComplete: true }))
      .rejects.toThrow('Could not read');
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it('treats a malformed save response as unconfirmed', async () => {
    global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => null });
    await expect(saveProfileStep(1, { location: 'Chennai' }, { requireComplete: true }))
      .rejects.toThrow('Could not read your profile');
  });

  it('bounds profile read and save requests', async () => {
    jest.useFakeTimers();
    global.fetch = jest.fn((_url, init) => new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
    }));
    const read = getProfileSetup({ timeoutMs: 15_000, requireComplete: true });
    const readResult = expect(read).rejects.toThrow('Reading your profile took too long');
    await jest.advanceTimersByTimeAsync(15_000);
    await readResult;

    const save = saveProfileStep(1, { location: 'Chennai' }, { timeoutMs: 30_000, requireComplete: true });
    const saveResult = expect(save).rejects.toThrow('Reload your profile before trying again');
    await jest.advanceTimersByTimeAsync(30_000);
    await saveResult;
    expect(jest.getTimerCount()).toBe(0);
  });

});
