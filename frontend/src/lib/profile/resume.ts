import type { ParsedResume } from '../api/profileSetup';
import {
  emptyEducation,
  emptyExperience,
  levelFromApi,
  type EducationFields,
  type ExperienceFields,
  type MonthYear,
} from './entries';

/**
 * Putting what a resume contains into the form.
 *
 * Applying a resume REPLACES the sections a resume can fill, always:
 * education, experience, skills and languages become exactly what this resume
 * says, so a re-upload never leaves the old entries behind and uploading the
 * same resume twice is idempotent. Single fields the resume carries
 * (location, about, links) are replaced by the parsed value when present and
 * otherwise left alone; everything else the person typed (personas, username,
 * certifications, …) is not touched at all. De-duplication is the safety net
 * for a resume that lists the same thing twice.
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

const monthYear = (year?: number, month?: number): MonthYear => ({
  year: year ? String(year) : '',
  month: year && month ? String(month) : '',
});

/** First occurrence wins, keyed on a trimmed, case-insensitive key. */
function uniqueBy<T>(items: T[], keyOf: (item: T) => string, cap: number): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of items) {
    if (out.length >= cap) break;
    const key = keyOf(item).trim().toLowerCase().replace(/\s+/g, ' ');
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

/**
 * Applies a parsed resume to the form. One code path for the setup screen and
 * the profile editor: the resume-derived lists are replaced by what this
 * resume says, so a repeat upload is idempotent.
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

  const next: ProfileDraft = {
    ...current,
    skills: [],
    languages: [],
    education: [],
    experience: [],
  };

  // Single fields: replaced by the parsed value when the resume carries one,
  // otherwise kept. Nothing here appends, so a repeat upload is idempotent.
  const replaceText = (key: 'location' | 'about' | 'linkedin' | 'portfolio') => {
    const value = parsed[key]?.trim();
    if (value && value !== next[key]) {
      next[key] = value;
      filled.details += 1;
    }
  };
  replaceText('location');
  replaceText('about');
  replaceText('linkedin');
  replaceText('portfolio');

  // Lists: the parsed value is the whole list.
  const skills = uniqueBy(
    parsed.skills.map((s) => s.trim().replace(/\s+/g, ' ')).filter(Boolean),
    (skill) => skill,
    LIMITS.SKILLS,
  );
  next.skills = skills;
  filled.skills = skills.length;

  const languages = uniqueBy(
    parsed.languages.filter((l) => l.name.trim()),
    (l) => l.name,
    LIMITS.LANGUAGES,
  );
  next.languages = languages;
  filled.languages = languages.length;

  next.education = uniqueBy(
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
      })),
    // De-duplicate on place + start year, the same key pair the form uses.
    (entry) => `${entry.institution}|${entry.start.year}`,
    LIMITS.ENTRIES,
  );
  filled.education = next.education.length;

  next.experience = uniqueBy(
    parsed.experience
      .filter((item) => item.organisation.trim() || item.title.trim())
      .map((item) => ({
        ...emptyExperience(),
        organisation: item.organisation,
        jobTitle: item.title,
        start: monthYear(item.startYear, item.startMonth),
        end: monthYear(item.endYear, item.endMonth),
        current: Boolean(item.startYear) && !item.endYear,
      })),
    (entry) => `${entry.organisation}|${entry.jobTitle}|${entry.start.year}`,
    LIMITS.ENTRIES,
  );
  filled.experience = next.experience.length;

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
