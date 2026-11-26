/**
 * Education and work entries of the profile setup: their shape, the MMM-YYYY
 * date rules, validation, and the one-line summaries the preview card shows.
 * Pure functions only, so the rules can be tested without a DOM.
 */

export const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

export const YEAR_MIN = 1950;
export const YEAR_MAX = 2100;

/** month is "" or "1".."12"; year is "" or a four-digit string. */
export interface MonthYear {
  month: string;
  year: string;
}

export const emptyMonthYear = (): MonthYear => ({ month: '', year: '' });

export const EDUCATION_LEVELS = [
  'School',
  'Higher secondary',
  'Diploma',
  'Bachelor',
  'Master',
  'PhD',
] as const;

/** What the form shows <-> what the API stores. */
const LEVEL_LABELS: Record<string, string> = {
  school: 'School',
  higher_secondary: 'Higher secondary',
  diploma: 'Diploma',
  bachelor: 'Bachelor',
  master: 'Master',
  phd: 'PhD',
};

/** "higher_secondary" -> "Higher secondary", "phd" -> "PhD". */
export const levelFromApi = (level: string): string =>
  LEVEL_LABELS[String(level).toLowerCase()] ??
  String(level).replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());

/** "Higher secondary" -> "higher_secondary", "PhD" -> "phd". */
export const levelToApi = (label: string): string =>
  label.trim().toLowerCase().replace(/[\s-]+/g, '_');

/** An I2HUB organisation or institution page an entry is linked to (LinkedIn-style). */
export interface PageLink {
  kind: 'organization' | 'institution';
  id: string;
  name: string;
  slug: string | null;
}

export interface EducationFields {
  id?: string;
  institution: string;
  /** The institution's I2HUB page, when picked from the list. Typing clears it. */
  page?: PageLink | null;
  level: string;
  degree: string;
  grade: string;
  start: MonthYear;
  end: MonthYear;
  /** Still studying: the end date is not asked for and not saved. */
  current: boolean;
}

export interface ExperienceFields {
  id?: string;
  organisation: string;
  /** The organisation's (or institution's) I2HUB page, when picked from the list. */
  page?: PageLink | null;
  jobTitle: string;
  start: MonthYear;
  end: MonthYear;
  /** Still works here: the end date is not asked for and not saved. */
  current: boolean;
  /** Projects worked on at this organisation. */
  projects?: ExperienceProject[];
}

/** One project under a work experience entry. */
export interface ExperienceProject {
  projectName: string;
  projectRole: string;
  techStack: string;
  projectDescription: string;
  projectUrl: string;
  githubUrl: string;
}

export const emptyExperienceProject = (): ExperienceProject => ({
  projectName: '',
  projectRole: '',
  techStack: '',
  projectDescription: '',
  projectUrl: '',
  githubUrl: '',
});

export const emptyEducation = (): EducationFields => ({
  institution: '',
  level: '',
  degree: '',
  grade: '',
  start: emptyMonthYear(),
  end: emptyMonthYear(),
  current: false,
});

export const emptyExperience = (): ExperienceFields => ({
  organisation: '',
  jobTitle: '',
  start: emptyMonthYear(),
  end: emptyMonthYear(),
  current: false,
});

/* --------------------------------- dates -------------------------------- */

/** "Aug-2022", or just "2022" when no month was chosen, or "" when empty. */
export function formatMonthYear(value: MonthYear): string {
  const year = value.year.trim();
  if (!year) return '';
  const month = Number(value.month);
  return month >= 1 && month <= 12 ? `${MONTHS[month - 1]}-${year}` : year;
}

/** An error message, or null when the pair is acceptable (empty is fine). */
export function validateMonthYear(value: MonthYear): string | null {
  const year = value.year.trim();
  if (!year) {
    return value.month ? 'Add the year as well.' : null;
  }
  if (!/^\d{4}$/.test(year)) return 'Enter a 4-digit year, for example 2022.';
  const n = Number(year);
  if (n < YEAR_MIN || n > YEAR_MAX) {
    return `Enter a year between ${YEAR_MIN} and ${YEAR_MAX}.`;
  }
  return null;
}

/**
 * True when the end comes before the start. A missing month reads as January
 * for the start and December for the end, so a year-only range is never
 * "backwards" (the backend applies the same rule).
 */
export function endBeforeStart(start: MonthYear, end: MonthYear): boolean {
  if (!start.year || !end.year) return false;
  if (validateMonthYear(start) || validateMonthYear(end)) return false;
  const from = Number(start.year) * 12 + (Number(start.month) || 1);
  const to = Number(end.year) * 12 + (Number(end.month) || 12);
  return to < from;
}

/* ------------------------------ blank / valid ---------------------------- */

const isBlankDate = (v: MonthYear) => !v.month && !v.year.trim();

export const isEducationBlank = (e: EducationFields) =>
  !e.institution.trim() &&
  !e.level &&
  !e.degree.trim() &&
  !e.grade.trim() &&
  isBlankDate(e.start) &&
  isBlankDate(e.end) &&
  !e.current;

export const isExperienceBlank = (e: ExperienceFields) =>
  !e.organisation.trim() &&
  !e.jobTitle.trim() &&
  isBlankDate(e.start) &&
  isBlankDate(e.end) &&
  !e.current;

export type EntryErrors = Partial<Record<string, string>>;

/** An entry nobody touched is ignored; a touched one needs its required fields. */
export function validateEducation(e: EducationFields): EntryErrors {
  if (isEducationBlank(e)) return {};
  const errors: EntryErrors = {};
  if (!e.institution.trim()) errors.institution = 'Enter the institution name.';
  if (!e.level) errors.level = 'Select the education level.';
  const start = validateMonthYear(e.start);
  if (start) errors.start = start;
  if (!e.current) {
    const end = validateMonthYear(e.end);
    if (end) errors.end = end;
    else if (!start && endBeforeStart(e.start, e.end)) {
      errors.end = "The end date can't be before the start date.";
    }
  }
  return errors;
}

export function validateExperience(e: ExperienceFields): EntryErrors {
  if (isExperienceBlank(e)) return {};
  const errors: EntryErrors = {};
  if (!e.organisation.trim()) errors.organisation = 'Enter the company or organisation.';
  if (!e.jobTitle.trim()) errors.jobTitle = 'Enter your job title.';
  const start = validateMonthYear(e.start);
  if (start) errors.start = start;
  if (!e.current) {
    const end = validateMonthYear(e.end);
    if (end) errors.end = end;
    else if (!start && endBeforeStart(e.start, e.end)) {
      errors.end = "The end date can't be before the start date.";
    }
  }
  return errors;
}

/** Entries the server should receive: touched ones with their required fields. */
export const savableEducation = (entries: EducationFields[]) =>
  entries.filter((e) => e.institution.trim() && e.level);

export const savableExperience = (entries: ExperienceFields[]) =>
  entries.filter((e) => e.organisation.trim() && e.jobTitle.trim());

/* ---------------------- one-line summaries for the preview --------------- */

const clip = (text: string, max: number) =>
  text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;

/** One entry in the preview card: a title with its years, and where it was. */
export interface PreviewEntry {
  title: string;
  /** "2018 - 2022", "2021 - Present", or "" when no year was given. */
  years: string;
  /** The institution or company, shown small underneath. */
  org: string;
}

/** "2018 - 2022", a single year when both match, "2021 - Present" when current. */
export function yearRange(start: MonthYear, end: MonthYear, current: boolean): string {
  const from = start.year.trim();
  const to = end.year.trim();
  if (!from && !to) return '';
  if (current) return from ? `${from} – Present` : 'Present';
  if (from && to) return from === to ? from : `${from} – ${to}`;
  return from || to;
}

/** Education for the preview: the degree (or level), its years, and the institution. */
export function previewEducation(e: EducationFields): PreviewEntry {
  return {
    title: clip(e.degree.trim() || e.level, 40),
    years: yearRange(e.start, e.end, e.current),
    org: clip(e.institution.trim(), 48),
  };
}

/** Work for the preview: the job title, its years, and the company. */
export function previewExperience(e: ExperienceFields): PreviewEntry {
  return {
    title: clip(e.jobTitle.trim(), 40),
    years: yearRange(e.start, e.end, e.current),
    org: clip(e.organisation.trim(), 48),
  };
}

/** "B.Tech · Anna University": the degree if there is one, else the level. */
export function summariseEducation(e: EducationFields): string {
  const what = e.degree.trim() || e.level;
  const where = e.institution.trim();
  return clip([what, where].filter(Boolean).join(' · '), 48);
}

/** "Robotics Engineer · Acme Labs". */
export function summariseExperience(e: ExperienceFields): string {
  return clip(
    [e.jobTitle.trim(), e.organisation.trim()].filter(Boolean).join(' · '),
    48,
  );
}
