import { describe, expect, it } from '@jest/globals';

import type { ParsedResume } from './resume-parser';
import {
  planChangesProfile,
  planResumeSync,
  type ProfileEducationRow,
  type ProfileExperienceRow,
  type ProfileSnapshot,
  type ResumeSyncPlan,
} from './resume-profile-sync';

const resume: ParsedResume = {
  about: 'Results-driven Data Analyst and Information Technology graduate.',
  location: 'Trichy, Tamil Nadu',
  education: [{
    institution: 'Thiagarajar College of Engineering', level: 'bachelor',
    degree: 'Bachelor of Technology – Information Technology', startYear: 2021, endYear: 2025,
  }],
  experience: [
    { organisation: 'VDart', title: 'Associate Data Analyst Intern', startYear: 2025, startMonth: 12, endYear: 2026, endMonth: 5 },
    { organisation: 'Main Flow Service and Technologies', title: 'Data Analyst Intern', startYear: 2024, startMonth: 6, endYear: 2024, endMonth: 8 },
    { organisation: 'Trichy International Airport', title: 'Air Traffic Control Intern', startYear: 2024, startMonth: 7, endYear: 2024, endMonth: 7 },
  ],
  skills: ['Power BI', 'SQL', 'Python'],
  languages: [],
};

const empty: ProfileSnapshot = {
  bio: null, location: null, linkedin: null, portfolio: null,
  skills: [], languages: [], certifications: [], education: [], experience: [],
};

let nextId = 0;
const edu = (row: Partial<ProfileEducationRow>): ProfileEducationRow => ({
  id: `e${++nextId}`, institutionName: '', qualificationLevel: 'bachelor', degreeField: null,
  startYear: null, startMonth: null, endYear: null, endMonth: null, grade: null, ...row,
});
const job = (row: Partial<ProfileExperienceRow>): ProfileExperienceRow => ({
  id: `x${++nextId}`, organisationName: '', title: '', startYear: null, startMonth: null, endYear: null, endMonth: null, ...row,
});

const IMPORT_ID = 'test-import';

/** The snapshot a database would hold after running the plan. */
function apply(current: ProfileSnapshot, plan: ResumeSyncPlan): ProfileSnapshot {
  const section = <Row extends { id: string; source?: string | null; resumeImportId?: string | null }, Data>(
    rows: Row[],
    change: { remove: string[]; update: { id: string; data: Data; owner?: 'resume' | 'manual' }[]; create: Data[] },
  ) => [
    ...rows.filter((row) => !change.remove.includes(row.id))
      .map((row) => {
        const update = change.update.find((entry) => entry.id === row.id);
        return {
          ...row, ...update?.data,
          source: update ? update.owner ?? row.source ?? null : row.source ?? null,
          resumeImportId: update?.owner === 'resume' ? IMPORT_ID : row.resumeImportId ?? null,
        };
      }),
    ...change.create.map((data) => ({
      id: `n${++nextId}`, ...data, source: 'resume', resumeImportId: IMPORT_ID,
    }) as unknown as Row),
  ];
  const fieldSources: NonNullable<ProfileSnapshot['fieldSources']> = { ...current.fieldSources };
  for (const field of plan.ownedFields) fieldSources[field] = IMPORT_ID;
  for (const field of plan.releasedFields) delete fieldSources[field];
  return {
    bio: plan.bio ?? current.bio,
    location: plan.location ?? current.location,
    linkedin: plan.linkedin ?? current.linkedin,
    portfolio: plan.portfolio ?? current.portfolio,
    skills: plan.skills ?? current.skills,
    languages: plan.languages ?? current.languages,
    certifications: plan.certifications ?? current.certifications,
    fieldSources,
    importId: IMPORT_ID,
    education: section(current.education, plan.education),
    experience: section(current.experience, plan.experience),
  };
}

describe('resume profile sync', () => {
  it('fills an empty profile with everything the resume supports', () => {
    const plan = planResumeSync(empty, resume, null);
    const after = apply(empty, plan);
    expect(after.bio).toBe(resume.about);
    expect(after.location).toBe('Trichy, Tamil Nadu');
    expect(after.education).toHaveLength(1);
    expect(after.education[0]).toMatchObject({ institutionName: 'Thiagarajar College of Engineering', degreeField: 'Bachelor of Technology – Information Technology', startYear: 2021, endYear: 2025 });
    expect(after.experience.map((row) => [row.organisationName, row.title])).toEqual([
      ['VDart', 'Associate Data Analyst Intern'],
      ['Main Flow Service and Technologies', 'Data Analyst Intern'],
      ['Trichy International Airport', 'Air Traffic Control Intern'],
    ]);
    expect(after.skills).toEqual(['Power BI', 'SQL', 'Python']);
    expect(plan.summary).toMatchObject({ education: 1, experience: 3, skills: 3, details: 2 });
  });

  it('is idempotent: the same resume again changes nothing', () => {
    const once = apply(empty, planResumeSync(empty, resume, null));
    const again = planResumeSync(once, resume, resume);
    expect(planChangesProfile(again)).toBe(false);
  });

  it('corrects rows an older reader glued dates and places onto, without duplicating them', () => {
    const current: ProfileSnapshot = {
      ...empty,
      experience: [
        job({ organisationName: 'VDart Dec 2025', title: 'Associate Data Analyst Intern Trichy', startYear: 2025, startMonth: 12, endYear: 2026, endMonth: 5 }),
        job({ organisationName: 'Main Flow Service and Technologies Jun 2024', title: 'Data Analyst Intern Remote', startYear: 2024, startMonth: 6, endYear: 2024, endMonth: 8 }),
      ],
      education: [edu({ institutionName: 'Thiagarajar College of Engineering', degreeField: 'Bachelor of Technology', startYear: 2021, endYear: 2025 })],
    };
    const plan = planResumeSync(current, resume, null);
    const after = apply(current, plan);
    expect(after.experience).toHaveLength(3);
    expect(after.experience.map((row) => row.organisationName)).toEqual(['VDart', 'Main Flow Service and Technologies', 'Trichy International Airport']);
    expect(after.experience[0].id).toBe(current.experience[0].id);
    expect(plan.summary.corrected).toBe(3); // two glued jobs, one completed education row
    // The same school: the resume only adds the field of study, so the row is completed, not duplicated.
    expect(after.education).toHaveLength(1);
    expect(after.education[0]).toMatchObject({ id: current.education[0].id, degreeField: 'Bachelor of Technology – Information Technology' });
  });

  it('never replaces a value the person wrote with a different one', () => {
    const current: ProfileSnapshot = {
      ...empty,
      education: [edu({ institutionName: 'Thiagarajar College of Engineering', degreeField: 'B.Tech IT', grade: '8.1 CGPA', startYear: 2021, endYear: 2025 })],
    };
    const plan = planResumeSync(current, resume, null);
    expect(plan.education.update).toEqual([]);
    expect(plan.education.create).toEqual([]);
  });

  it('hides unverified values in review instead of losing them', () => {
    const current: ProfileSnapshot = {
      ...empty,
      bio: 'Backend developer.',
      location: 'Chennai',
      skills: ['Go', 'Zig'],
      education: [edu({ institutionName: 'Bishop Heber College', startYear: 2021, endYear: 2024 })],
      experience: [job({ organisationName: 'CredoPay Technology Pvt. Ltd.', title: 'Data Analyst', startYear: 2024 })],
      legacyFields: ['bio', 'location', 'skills'],
      importId: 'old-import',
    };
    const plan = planResumeSync(current, resume, null);
    const after = apply(current, plan);
    expect(after.bio).toBe(resume.about);
    expect(after.location).toBe(resume.location);
    expect(after.skills).toEqual(['Power BI', 'SQL', 'Python']);
    expect(plan.reviewedFields.map((entry) => entry.field)).toEqual(['bio', 'location', 'skills']);
    expect(plan.reviewedFields.find((entry) => entry.field === 'bio')?.value).toBe('Backend developer.');
    expect(after.education.map((row) => row.institutionName)).toContain('Bishop Heber College');
    expect(after.experience.map((row) => row.organisationName)).toContain('CredoPay Technology Pvt. Ltd.');
  });

  it('replaces what the previous resume imported with what the new one says', () => {
    const old: ParsedResume = {
      about: 'Old summary.', location: 'Chennai',
      education: [{ institution: 'Bishop Heber College', level: 'bachelor', startYear: 2021, endYear: 2024 }],
      experience: [{ organisation: 'CredoPay', title: 'Data Analyst', startYear: 2024 }],
      skills: ['Apache Spark', 'SQL'],
      languages: [],
    };
    const imported = apply(empty, planResumeSync(empty, old, null));
    const current = {
      ...imported,
      experience: [...imported.experience, job({ organisationName: 'Volunteer Org', title: 'Mentor', startYear: 2023 })],
    };
    const plan = planResumeSync(current, resume, old);
    const after = apply(current, plan);
    expect(after.bio).toBe(resume.about);
    expect(after.location).toBe('Trichy, Tamil Nadu');
    expect(after.education.map((row) => row.institutionName)).toEqual(['Thiagarajar College of Engineering']);
    expect(after.experience.map((row) => row.organisationName)).toEqual([
      'Volunteer Org', 'VDart', 'Main Flow Service and Technologies', 'Trichy International Airport',
    ]);
    expect(after.skills).toEqual(['Power BI', 'SQL', 'Python']);
    expect(plan.summary.removed).toBeGreaterThanOrEqual(3);
  });

  it('keeps a previously imported row the person edited since', () => {
    const old: ParsedResume = { ...resume, experience: [{ organisation: 'CredoPay', title: 'Data Analyst', startYear: 2024 }] };
    const imported = apply(empty, planResumeSync(empty, old, null));
    const edited = {
      ...imported,
      experience: imported.experience.map((row) => ({
        ...row, title: 'Senior Data Analyst', source: 'manual', resumeImportId: null,
      })),
    };
    const after = apply(edited, planResumeSync(edited, resume, old));
    expect(after.experience.map((row) => row.organisationName)).toContain('CredoPay');
  });

  it('never clears values when the resume yields nothing', () => {
    const current: ProfileSnapshot = { ...empty, bio: 'Mine.', location: 'Madurai', skills: ['SQL'], education: [edu({ institutionName: 'A' })] };
    const plan = planResumeSync(current, { education: [], experience: [], skills: [], languages: [] }, null);
    expect(planChangesProfile(plan)).toBe(false);
  });

  it('keeps the profile skill limit and reports what did not fit', () => {
    const current = { ...empty, skills: Array.from({ length: 28 }, (_, index) => `Own ${index}`) };
    const plan = planResumeSync(current, resume, null);
    expect(plan.skills).toHaveLength(30);
    expect(plan.summary).toMatchObject({ skills: 2, skipped: { skills: 1 } });
  });

  it('fills links from the resume and moves an unverified link to review', () => {
    const links = {
      linkedin: 'https://linkedin.com/in/jane',
      portfolio: 'https://jane.dev',
    };
    const current: ProfileSnapshot = {
      ...empty,
      linkedin: 'https://linkedin.com/in/manual',
      fieldSources: { linkedin: 'old-import' },
      importId: 'new-import',
    };
    const next = { ...resume, ...links };
    const plan = planResumeSync(current, next, null);
    expect(plan.linkedin).toBe(links.linkedin);
    expect(plan.portfolio).toBe(links.portfolio);
    expect(plan.reviewedFields).toMatchObject([
      { field: 'linkedin', reason: 'earlier_resume', importId: 'old-import' },
    ]);
    expect(apply(current, plan).linkedin).toBe(links.linkedin);

    const linksOnly: ParsedResume = { education: [], experience: [], skills: [], languages: [], ...links };
    const imported = apply(empty, planResumeSync(empty, linksOnly, null));
    const updated: ParsedResume = {
      ...linksOnly,
      linkedin: 'https://linkedin.com/in/jane-new',
      portfolio: 'https://jane-new.dev',
    };
    expect(planResumeSync(imported, updated, linksOnly)).toMatchObject({
      linkedin: updated.linkedin,
      portfolio: updated.portfolio,
    });
    expect(planChangesProfile(planResumeSync(imported, linksOnly, linksOnly))).toBe(false);
  });

  it('adds certifications only from the resume, and leaves saved ones alone otherwise', () => {
    const saved = { name: 'AWS Cloud Practitioner', issuer: 'Amazon', year: 2025, credential_url: null };
    const current = { ...empty, certifications: [saved] };
    expect(planResumeSync(current, resume, null).certifications).toBeUndefined();
    const plan = planResumeSync(current, { ...resume, certifications: [{ name: 'Google Data Analytics', issuer: 'Coursera', year: 2024 }, { name: 'aws cloud practitioner' }] }, null);
    expect(plan.certifications).toEqual([saved, { name: 'Google Data Analytics', issuer: 'Coursera', year: 2024, credential_url: null }]);
  });

  it('respects the entry limits', () => {
    const current = { ...empty, experience: Array.from({ length: 9 }, (_, index) => job({ organisationName: `Org ${index}`, title: 'Role', startYear: 2000 + index })) };
    const plan = planResumeSync(current, resume, null);
    expect(plan.experience.create).toHaveLength(1);
    expect(plan.summary.skipped.experience).toBe(2);
  });
});
