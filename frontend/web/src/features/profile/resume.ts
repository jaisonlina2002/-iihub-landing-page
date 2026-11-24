import type { ParsedResume } from './api/profileSetup';
import {
  emptyEducation,
  emptyExperience,
  EDUCATION_LEVELS,
  isEducationBlank,
  isExperienceBlank,
  levelFromApi,
  validateEducation,
  validateExperience,
  type EducationFields,
  type ExperienceFields,
  type MonthYear,
} from './entries';

/**
 * Putting what a resume contains into the form.
 *
 * Suggestions fill empty fields and append new entries without replacing
 * existing profile data. Duplicate suggestions are ignored.
 */

export interface ProfileDraft {
  location: string;
  about: string;
  linkedin: string;
  portfolio: string;
  skills: string[];
  languages: { name: string; level: string }[];
  education: EducationFields[];
  experience: ExperienceFields[];
}

export interface ResumeFilled {
  education: number;
  experience: number;
  skills: number;
  languages: number;
  /** location, about, LinkedIn, portfolio: how many single fields were filled. */
  details: number;
}

export interface ResumeMergeResult {
  next: ProfileDraft;
  filled: ResumeFilled;
  /** Everything that was filled; 0 means the resume added nothing new. */
  total: number;
}

export const LIMITS = {
  ENTRIES: 10,
  SKILLS: 30,
  LANGUAGES: 15,
} as const;

export const RESUME_MAX_BYTES = 5 * 1024 * 1024;
export const RESUME_ACCEPT = '.pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document';

/** Client-side feedback only; the server repeats and extends these checks. */
export async function validateResumeFile(file: File): Promise<string | null> {
  const extension = file.name.toLowerCase().match(/\.(pdf|docx)$/)?.[1];
  if (!extension) return 'Upload a PDF or Word (.docx) file.';
  if (!file.size) return 'That file is empty.';
  if (file.size > RESUME_MAX_BYTES) return 'That file is larger than 5 MB.';

  const mime = file.type.split(';')[0].trim().toLowerCase();
  const accepted = extension === 'pdf'
    ? ['application/pdf', 'application/x-pdf', 'application/force-download', 'application/octet-stream']
    : ['application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/octet-stream'];
  if (mime && !accepted.includes(mime)) return 'The file type does not match its extension.';

  const bytes = await new Promise<Uint8Array>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (reader.result instanceof ArrayBuffer) resolve(new Uint8Array(reader.result));
      else reject(new Error('Could not read the file. Please try again.'));
    };
    reader.onerror = () => reject(new Error('Could not read the file. Please try again.'));
    reader.onabort = () => reject(new Error('File reading was cancelled. Please try again.'));
    reader.readAsArrayBuffer(file.slice(0, 5));
  });
  const signature = extension === 'pdf' ? [0x25, 0x50, 0x44, 0x46, 0x2d] : [0x50, 0x4b, 0x03, 0x04];
  return signature.every((value, index) => bytes[index] === value)
    ? null
    : 'The file content does not match its extension.';
}

const monthYear = (year?: number, month?: number): MonthYear => ({
  year: year ? String(year) : '',
  month: year && month ? String(month) : '',
});

function appendUnique<T>(existing: T[], items: T[], keyOf: (item: T) => string, cap: number): T[] {
  const normalize = (item: T) => keyOf(item).trim().toLowerCase().replace(/\s+/g, ' ');
  const seen = new Set(existing.map(normalize));
  const out = [...existing];
  for (const item of items) {
    if (out.length >= cap) break;
    const key = normalize(item);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

/**
 * Applies a parsed resume to the form. One code path for the setup screen and
 * the profile editor. Existing entries are retained, and repeat uploads are
 * idempotent.
 */
export function mergeResume(
  start: ProfileDraft,
  parsed: ParsedResume,
): ResumeMergeResult {
  const current = start;
  const filled: ResumeFilled = {
    education: 0,
    experience: 0,
    skills: 0,
    languages: 0,
    details: 0,
  };

  const next: ProfileDraft = { ...current };

  const fillText = (key: 'location' | 'about' | 'linkedin' | 'portfolio') => {
    const value = parsed[key]?.trim();
    if (value && !next[key].trim()) {
      next[key] = value;
      filled.details += 1;
    }
  };
  fillText('location');
  fillText('about');
  fillText('linkedin');
  fillText('portfolio');

  next.skills = appendUnique(
    current.skills,
    parsed.skills.map((s) => s.trim().replace(/\s+/g, ' ')).filter(Boolean),
    (skill) => skill,
    LIMITS.SKILLS,
  );
  filled.skills = next.skills.length - current.skills.length;

  const existingLanguages = current.languages.filter((language) => language.name.trim());
  const languages = appendUnique(
    existingLanguages,
    parsed.languages.filter((l) => l.name.trim()),
    (l) => l.name,
    LIMITS.LANGUAGES,
  );
  filled.languages = languages.length - existingLanguages.length;
  next.languages = filled.languages ? languages : current.languages;

  const existingEducation = current.education.filter((entry) => !isEducationBlank(entry) || entry.page);
  const education = appendUnique(
    existingEducation,
    parsed.education
      .filter((item) => item.institution.trim())
      .map((item) => ({
        ...emptyEducation(),
        institution: item.institution,
        level: levelFromApi(item.level),
        degree: item.degree ?? '',
        grade: item.grade ?? '',
        start: monthYear(item.startYear, item.startMonth),
        end: monthYear(item.endYear, item.endMonth),
        current: Boolean(item.startYear) && !item.endYear,
      }))
      .filter((entry) =>
        EDUCATION_LEVELS.some((level) => level === entry.level) &&
        Object.keys(validateEducation(entry)).length === 0,
      ),
    // De-duplicate on place + start year, the same key pair the form uses.
    (entry) => `${entry.institution}|${entry.start.year}`,
    LIMITS.ENTRIES,
  );
  filled.education = education.length - existingEducation.length;
  next.education = filled.education ? education : current.education;

  const existingExperience = current.experience.filter(
    (entry) => !isExperienceBlank(entry) || entry.page || entry.projects?.length,
  );
  const experience = appendUnique(
    existingExperience,
    parsed.experience
      .filter((item) => item.organisation.trim() || item.title.trim())
      .map((item) => ({
        ...emptyExperience(),
        organisation: item.organisation,
        jobTitle: item.title,
        start: monthYear(item.startYear, item.startMonth),
        end: monthYear(item.endYear, item.endMonth),
        current: Boolean(item.startYear) && !item.endYear,
      }))
      .filter((entry) => Object.keys(validateExperience(entry)).length === 0),
    (entry) => `${entry.organisation}|${entry.jobTitle}|${entry.start.year}`,
    LIMITS.ENTRIES,
  );
  filled.experience = experience.length - existingExperience.length;
  next.experience = filled.experience ? experience : current.experience;

  const total =
    filled.education +
    filled.experience +
    filled.skills +
    filled.languages +
    filled.details;
  return { next, filled, total };
}

/** "2 education entries, 1 job, 8 skills" - for the banner after an upload. */
export function describeFilled(filled: ResumeFilled): string {
  const parts: string[] = [];
  const plural = (n: number, one: string, many: string) =>
    `${n} ${n === 1 ? one : many}`;
  if (filled.education) {
    parts.push(plural(filled.education, 'education entry', 'education entries'));
  }
  if (filled.experience) parts.push(plural(filled.experience, 'job', 'jobs'));
  if (filled.skills) parts.push(plural(filled.skills, 'skill', 'skills'));
  if (filled.languages) {
    parts.push(plural(filled.languages, 'language', 'languages'));
  }
  if (filled.details) {
    parts.push(plural(filled.details, 'profile detail', 'profile details'));
  }
  return parts.join(', ');
}
