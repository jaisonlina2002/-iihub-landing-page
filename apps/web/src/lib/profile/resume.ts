import type { ParsedResume } from '../api/profileSetup';
import {
  emptyEducation,
  emptyExperience,
  isEducationBlank,
  isExperienceBlank,
  levelFromApi,
  type EducationFields,
  type ExperienceFields,
  type MonthYear,
} from './entries';

/**
 * Putting what a resume contains into the form.
 *
 * The rule that matters: a resume only ever FILLS GAPS. Anything the person
 * has already typed is kept exactly as it is. Lists are topped up, never
 * replaced, so nothing is lost if they upload a second file.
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

const same = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

export function mergeResume(
  current: ProfileDraft,
  parsed: ParsedResume,
): ResumeMergeResult {
  const filled: ResumeFilled = {
    education: 0,
    experience: 0,
    skills: 0,
    languages: 0,
    details: 0,
  };

  const next: ProfileDraft = {
    ...current,
    skills: [...current.skills],
    languages: current.languages.map((language) => ({ ...language })),
    education: [...current.education],
    experience: [...current.experience],
  };

  // Single fields: only when empty.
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

  // Skills: add the ones not already there.
  for (const skill of parsed.skills) {
    if (next.skills.length >= LIMITS.SKILLS) break;
    if (next.skills.some((existing) => same(existing, skill))) continue;
    next.skills.push(skill);
    filled.skills += 1;
  }

  // Languages: add the ones not already there (blank rows are dropped first).
  next.languages = next.languages.filter((language) => language.name.trim());
  for (const language of parsed.languages) {
    if (next.languages.length >= LIMITS.LANGUAGES) break;
    if (next.languages.some((existing) => same(existing.name, language.name))) {
      continue;
    }
    next.languages.push({ name: language.name, level: language.level });
    filled.languages += 1;
  }

  // Education: blank rows make way; a row for the same place and start is skipped.
  next.education = next.education.filter((entry) => !isEducationBlank(entry));
  for (const item of parsed.education) {
    if (next.education.length >= LIMITS.ENTRIES) break;
    const duplicate = next.education.some(
      (entry) =>
        same(entry.institution, item.institution) &&
        entry.start.year ===
          (item.startYear ? String(item.startYear) : entry.start.year),
    );
    if (duplicate) continue;
    next.education.push({
      ...emptyEducation(),
      institution: item.institution,
      level: levelFromApi(item.level),
      degree: item.degree ?? '',
      grade: item.grade ?? '',
      start: monthYear(item.startYear, item.startMonth),
      end: monthYear(item.endYear, item.endMonth),
      current: Boolean(item.startYear) && !item.endYear,
    });
    filled.education += 1;
  }

  // Work: same rule.
  next.experience = next.experience.filter((entry) => !isExperienceBlank(entry));
  for (const item of parsed.experience) {
    if (next.experience.length >= LIMITS.ENTRIES) break;
    const duplicate = next.experience.some(
      (entry) =>
        same(entry.organisation, item.organisation) &&
        same(entry.jobTitle, item.title),
    );
    if (duplicate) continue;
    next.experience.push({
      ...emptyExperience(),
      organisation: item.organisation,
      jobTitle: item.title,
      start: monthYear(item.startYear, item.startMonth),
      end: monthYear(item.endYear, item.endMonth),
      current: Boolean(item.startYear) && !item.endYear,
    });
    filled.experience += 1;
  }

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
