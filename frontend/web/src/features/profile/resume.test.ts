import { describeApplied, RESUME_MAX_BYTES, validateResumeFile } from './resume';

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

describe('what an upload changed', () => {
  const none = { education: 0, experience: 0, skills: 0, languages: 0, certifications: 0, details: 0, removed: 0, corrected: 0, skipped: { skills: 0, education: 0, experience: 0, certifications: 0 } };

  it('lists what was added, in plain words', () => {
    expect(describeApplied({ ...none, experience: 3, education: 1, skills: 30, details: 1 }))
      .toBe('Added 3 jobs, 1 education entry, 30 skills and 1 profile detail.');
  });

  it('says when earlier entries were corrected and when something did not fit', () => {
    expect(describeApplied({ ...none, corrected: 2, skipped: { ...none.skipped, skills: 6 } }))
      .toBe('Corrected 2 entries from an earlier upload. 6 skills did not fit the 30-skill limit.');
  });

  it('says when nothing was new', () => {
    expect(describeApplied(none)).toBe('Everything in this resume was already on your profile.');
  });
});
