import type { ParsedEducation, ParsedExperience, ParsedResume } from './resume-parser';

/**
 * How an uploaded resume updates the saved profile, decided without a
 * database so every rule can be tested. ProfileService.applyResume runs the
 * plan in one transaction.
 *
 * The profile has no column saying where a row came from, so "imported from a
 * resume" is decided from evidence, never assumed:
 *
 *  - a row that EXACTLY matches what the previous stored resume yields was
 *    imported from it (a person who edits it makes it theirs);
 *  - a row whose name is a new entry's name with a date or place glued on
 *    ("VDart Dec 2025", "Data Analyst Intern Remote") is a bad earlier import
 *    of that entry and is corrected in place (same id, no duplicate);
 *  - everything else is the person's own and is never changed or removed.
 *
 * Empty results never clear a value, and running the same resume twice
 * changes nothing the second time.
 */

export interface ProfileEducationRow {
  id: string;
  institutionName: string;
  qualificationLevel: string;
  degreeField: string | null;
  startYear: number | null;
  startMonth: number | null;
  endYear: number | null;
  endMonth: number | null;
  grade: string | null;
}

export interface ProfileExperienceRow {
  id: string;
  organisationName: string;
  title: string;
  startYear: number | null;
  startMonth: number | null;
  endYear: number | null;
  endMonth: number | null;
}

export interface ProfileCertification {
  name: string;
  issuer: string;
  year: number | null;
  credential_url: string | null;
}

export interface ProfileSnapshot {
  bio: string | null;
  location: string | null;
  linkedin: string | null;
  portfolio: string | null;
  skills: string[];
  languages: { language: string; level: string }[];
  certifications: ProfileCertification[];
  education: ProfileEducationRow[];
  experience: ProfileExperienceRow[];
}

export type EducationData = Omit<ProfileEducationRow, 'id'>;
export type ExperienceData = Omit<ProfileExperienceRow, 'id'>;

export interface ResumeSyncPlan {
  bio?: string;
  location?: string;
  linkedin?: string;
  portfolio?: string;
  skills?: string[];
  languages?: { language: string; level: string }[];
  certifications?: ProfileCertification[];
  education: { remove: string[]; update: { id: string; data: EducationData }[]; create: EducationData[] };
  experience: { remove: string[]; update: { id: string; data: ExperienceData }[]; create: ExperienceData[] };
  summary: ResumeSyncSummary;
}

/** Counts only: safe to log, to audit and to show. */
export interface ResumeSyncSummary {
  education: number;
  experience: number;
  skills: number;
  languages: number;
  certifications: number;
  details: number;
  /** Rows from the previous resume that the new one no longer lists. */
  removed: number;
  /** Earlier imports with a date or place glued on, corrected in place. */
  corrected: number;
  /** Found in the resume but over a profile limit, so not saved. */
  skipped: { skills: number; education: number; experience: number; certifications: number };
}

export const SYNC_LIMITS = {
  EDUCATION: 10,
  EXPERIENCE: 10,
  SKILLS: 30,
  SKILL_LENGTH: 50,
  LANGUAGES: 15,
  CERTIFICATIONS: 20,
  ABOUT: 3000,
  LOCATION: 150,
  URL: 2000,
  INSTITUTION: 200,
  ORGANISATION: 200,
  TITLE: 150,
  DEGREE: 300,
  GRADE: 50,
  CERTIFICATION_TEXT: 150,
} as const;

const LEVELS = new Set(['school', 'higher_secondary', 'diploma', 'bachelor', 'master', 'phd']);

const norm = (value: string | null | undefined) =>
  (value ?? '').toLowerCase().replace(/[^\p{L}\p{N}+#.]+/gu, ' ').replace(/\s+/g, ' ').trim();

const MONTH = '(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*';
/** Dates, "present" and work modes an older reader glued to the end of a name. */
const GLUED_TAIL = new RegExp(
  `(?:\\s+(?:${MONTH}|(?:19|20)\\d{2}|present|current|remote|hybrid|onsite|on site|in progress))+$`,
  'i',
);

/** "VDart Dec 2025" -> "vdart"; "Air Traffic Control Intern" stays itself. */
function baseName(value: string | null | undefined): string {
  return norm(value).replace(GLUED_TAIL, '').trim();
}

/** One title is the other with a trailing place or mode ("data analyst intern remote"). */
function sameTitle(existing: string, incoming: string): boolean {
  const a = baseName(existing);
  const b = baseName(incoming);
  if (!a || !b) return a === b;
  if (a === b) return true;
  const [longer, shorter] = a.length >= b.length ? [a, b] : [b, a];
  // At most two extra words (a city), never a different role.
  return longer.startsWith(`${shorter} `) && longer.slice(shorter.length).trim().split(' ').length <= 2;
}

function educationData(entry: ParsedEducation): EducationData | null {
  const institution = entry.institution?.trim();
  if (!institution || !LEVELS.has(entry.level)) return null;
  return {
    institutionName: institution.slice(0, SYNC_LIMITS.INSTITUTION),
    qualificationLevel: entry.level,
    degreeField: entry.degree?.trim() ? entry.degree.trim().slice(0, SYNC_LIMITS.DEGREE) : null,
    startYear: entry.startYear ?? null,
    startMonth: entry.startYear && entry.startMonth ? entry.startMonth : null,
    endYear: entry.endYear ?? null,
    endMonth: entry.endYear && entry.endMonth ? entry.endMonth : null,
    grade: entry.grade?.trim() ? entry.grade.trim().slice(0, SYNC_LIMITS.GRADE) : null,
  };
}

function experienceData(entry: ParsedExperience): ExperienceData | null {
  const organisation = entry.organisation?.trim();
  const title = entry.title?.trim();
  if (!organisation || !title) return null;
  return {
    organisationName: organisation.slice(0, SYNC_LIMITS.ORGANISATION),
    title: title.slice(0, SYNC_LIMITS.TITLE),
    startYear: entry.startYear ?? null,
    startMonth: entry.startYear && entry.startMonth ? entry.startMonth : null,
    endYear: entry.endYear ?? null,
    endMonth: entry.endYear && entry.endMonth ? entry.endMonth : null,
  };
}

const sameEducation = (row: EducationData, data: EducationData) =>
  norm(row.institutionName) === norm(data.institutionName) &&
  row.qualificationLevel === data.qualificationLevel &&
  norm(row.degreeField) === norm(data.degreeField) &&
  row.startYear === data.startYear && row.startMonth === data.startMonth &&
  row.endYear === data.endYear && row.endMonth === data.endMonth &&
  norm(row.grade) === norm(data.grade);

const sameExperience = (row: ExperienceData, data: ExperienceData) =>
  norm(row.organisationName) === norm(data.organisationName) &&
  norm(row.title) === norm(data.title) &&
  row.startYear === data.startYear && row.startMonth === data.startMonth &&
  row.endYear === data.endYear && row.endMonth === data.endMonth;

/** The same school, started the same year (or no year on either side). */
const educationMatches = (row: EducationData, data: EducationData) =>
  baseName(row.institutionName) === baseName(data.institutionName) && row.startYear === data.startYear;

/** The same employer and role, started the same year. */
const experienceMatches = (row: ExperienceData, data: ExperienceData) =>
  baseName(row.organisationName) === baseName(data.organisationName) &&
  row.startYear === data.startYear &&
  sameTitle(row.title, data.title);

/**
 * The resume only ADDS to the row: every value it differs on is empty in the
 * row, or the row's text is the start of the resume's ("Bachelor of
 * Technology" -> "Bachelor of Technology – Information Technology"). Nothing
 * the person wrote is replaced by something different.
 */
function onlyAdds(row: Record<string, unknown>, data: Record<string, unknown>): boolean {
  return Object.keys(data).every((key) => {
    const before = row[key];
    const after = data[key];
    if (after === null || after === undefined || after === '') return before === after || before === null || before === undefined || before === '';
    if (before === null || before === undefined || before === '') return true;
    if (typeof before === 'string' && typeof after === 'string') {
      const a = norm(before);
      const b = norm(after);
      return a === b || b.startsWith(`${a} `);
    }
    return before === after;
  });
}

/** A row whose name carries text the cleaner reading does not: an older reader's glued import. */
const educationLooksGlued = (row: EducationData, data: EducationData) =>
  norm(row.institutionName) !== norm(data.institutionName);
const experienceLooksGlued = (row: ExperienceData, data: ExperienceData) =>
  norm(row.organisationName) !== norm(data.organisationName) || norm(row.title) !== norm(data.title);

interface SectionPlan<Data> {
  remove: string[];
  update: { id: string; data: Data }[];
  create: Data[];
  added: number;
  removed: number;
  corrected: number;
  skipped: number;
  /** Rows the section ends with, for counting. */
  total: number;
}

function planSection<Row extends { id: string } & Data, Data>(
  rows: Row[],
  incoming: Data[],
  previous: Data[],
  rules: {
    same: (row: Data, data: Data) => boolean;
    matches: (row: Data, data: Data) => boolean;
    glued: (row: Data, data: Data) => boolean;
    max: number;
  },
): SectionPlan<Data> {
  const plan: SectionPlan<Data> = { remove: [], update: [], create: [], added: 0, removed: 0, corrected: 0, skipped: 0, total: 0 };
  const fromPrevious = (row: Row) => previous.some((data) => rules.same(row, data));
  const claimed = new Set<string>();

  for (const data of incoming) {
    const match = rows.find((row) => !claimed.has(row.id) && rules.matches(row, data));
    if (match) {
      claimed.add(match.id);
      if (rules.same(match, data)) continue;
      // Correct an earlier import; a row the person wrote themselves stays theirs.
      if (
        fromPrevious(match) || rules.glued(match, data) ||
        onlyAdds(match as unknown as Record<string, unknown>, data as unknown as Record<string, unknown>)
      ) {
        plan.update.push({ id: match.id, data });
        plan.corrected += 1;
      }
      continue;
    }
    if (plan.create.some((created) => rules.matches(created as Data, data))) continue;
    plan.create.push(data);
  }

  // Imported from the previous resume, unchanged since, and no longer listed.
  for (const row of rows) {
    if (claimed.has(row.id)) continue;
    if (fromPrevious(row)) {
      plan.remove.push(row.id);
      plan.removed += 1;
    }
  }

  const room = rules.max - (rows.length - plan.remove.length);
  if (plan.create.length > room) {
    plan.skipped = plan.create.length - Math.max(0, room);
    plan.create = plan.create.slice(0, Math.max(0, room));
  }
  plan.added = plan.create.length;
  plan.total = rows.length - plan.remove.length + plan.create.length;
  return plan;
}

const skillKey = (skill: string) => skill.trim().replace(/\s+/g, ' ').toLowerCase();

export function planResumeSync(
  current: ProfileSnapshot,
  next: ParsedResume,
  previous: ParsedResume | null,
): ResumeSyncPlan {
  const summary: ResumeSyncSummary = {
    education: 0, experience: 0, skills: 0, languages: 0, certifications: 0, details: 0,
    removed: 0, corrected: 0,
    skipped: { skills: 0, education: 0, experience: 0, certifications: 0 },
  };
  const plan: ResumeSyncPlan = {
    education: { remove: [], update: [], create: [] },
    experience: { remove: [], update: [], create: [] },
    summary,
  };

  const collect = <T, D>(items: T[] | undefined, map: (item: T) => D | null) =>
    (items ?? []).map(map).filter((item): item is D => item !== null);

  const education = planSection(
    current.education,
    collect(next.education, educationData),
    collect(previous?.education, educationData),
    { same: sameEducation, matches: educationMatches, glued: educationLooksGlued, max: SYNC_LIMITS.EDUCATION },
  );
  plan.education = { remove: education.remove, update: education.update, create: education.create };
  summary.education = education.added;
  summary.skipped.education = education.skipped;

  const experience = planSection(
    current.experience,
    collect(next.experience, experienceData),
    collect(previous?.experience, experienceData),
    { same: sameExperience, matches: experienceMatches, glued: experienceLooksGlued, max: SYNC_LIMITS.EXPERIENCE },
  );
  plan.experience = { remove: experience.remove, update: experience.update, create: experience.create };
  summary.experience = experience.added;
  summary.skipped.experience = experience.skipped;
  summary.removed = education.removed + experience.removed;
  summary.corrected = education.corrected + experience.corrected;

  // About and location: filled when empty, or replaced when they are still
  // exactly what the previous resume said. Never cleared, never overwrite
  // something the person wrote.
  const about = next.about?.trim().slice(0, SYNC_LIMITS.ABOUT);
  if (about && norm(about) !== norm(current.bio) &&
      (!current.bio?.trim() || (previous?.about && norm(previous.about) === norm(current.bio)))) {
    plan.bio = about;
    summary.details += 1;
  }
  const location = next.location?.trim().slice(0, SYNC_LIMITS.LOCATION);
  if (location && norm(location) !== norm(current.location) &&
      (!current.location?.trim() || (previous?.location && norm(previous.location) === norm(current.location)))) {
    plan.location = location;
    summary.details += 1;
  }

  const linkedin = next.linkedin?.trim().slice(0, SYNC_LIMITS.URL);
  if (linkedin && norm(linkedin) !== norm(current.linkedin) &&
      (!current.linkedin?.trim() || (previous?.linkedin && norm(previous.linkedin) === norm(current.linkedin)))) {
    plan.linkedin = linkedin;
    summary.details += 1;
  }
  const portfolio = next.portfolio?.trim().slice(0, SYNC_LIMITS.URL);
  if (portfolio && norm(portfolio) !== norm(current.portfolio) &&
      (!current.portfolio?.trim() || (previous?.portfolio && norm(previous.portfolio) === norm(current.portfolio)))) {
    plan.portfolio = portfolio;
    summary.details += 1;
  }

  // Skills: drop the previous resume's skills the new one no longer lists,
  // keep the person's own, then add the resume's in its order up to the cap.
  const incomingSkills = (next.skills ?? [])
    .map((skill) => skill.trim().replace(/\s+/g, ' '))
    .filter((skill) => skill && skill.length <= SYNC_LIMITS.SKILL_LENGTH);
  const incomingKeys = new Set(incomingSkills.map(skillKey));
  const previousKeys = new Set((previous?.skills ?? []).map(skillKey));
  const keptSkills = current.skills.filter((skill) => !(previousKeys.has(skillKey(skill)) && !incomingKeys.has(skillKey(skill))));
  const haveSkills = new Set(keptSkills.map(skillKey));
  const addedSkills: string[] = [];
  for (const skill of incomingSkills) {
    if (haveSkills.has(skillKey(skill))) continue;
    haveSkills.add(skillKey(skill));
    if (keptSkills.length + addedSkills.length >= SYNC_LIMITS.SKILLS) {
      summary.skipped.skills += 1;
      continue;
    }
    addedSkills.push(skill);
  }
  if (addedSkills.length || keptSkills.length !== current.skills.length) {
    plan.skills = [...keptSkills, ...addedSkills];
    summary.skills = addedSkills.length;
    summary.removed += current.skills.length - keptSkills.length;
  }

  // Languages: added when new, never removed.
  const languageKeys = new Set(current.languages.map((entry) => skillKey(entry.language)));
  const newLanguages = (next.languages ?? [])
    .filter((entry) => entry.name?.trim() && !languageKeys.has(skillKey(entry.name)))
    .slice(0, Math.max(0, SYNC_LIMITS.LANGUAGES - current.languages.length))
    .map((entry) => ({ language: entry.name.trim(), level: entry.level }));
  if (newLanguages.length) {
    plan.languages = [...current.languages, ...newLanguages];
    summary.languages = newLanguages.length;
  }

  // Certifications: only ones the resume lists in its own section, added
  // when new. A resume without them leaves the saved list as it is.
  const certificationKeys = new Set(current.certifications.map((entry) => skillKey(entry.name)));
  const newCertifications: ProfileCertification[] = [];
  for (const entry of next.certifications ?? []) {
    const name = entry.name?.trim().slice(0, SYNC_LIMITS.CERTIFICATION_TEXT);
    if (!name || certificationKeys.has(skillKey(name))) continue;
    certificationKeys.add(skillKey(name));
    if (current.certifications.length + newCertifications.length >= SYNC_LIMITS.CERTIFICATIONS) {
      summary.skipped.certifications += 1;
      continue;
    }
    newCertifications.push({
      name,
      issuer: entry.issuer?.trim().slice(0, SYNC_LIMITS.CERTIFICATION_TEXT) ?? '',
      year: entry.year ?? null,
      credential_url: null,
    });
  }
  if (newCertifications.length) {
    plan.certifications = [...current.certifications, ...newCertifications];
    summary.certifications = newCertifications.length;
  }

  return plan;
}

/** Whether the plan changes anything at all. */
export function planChangesProfile(plan: ResumeSyncPlan): boolean {
  return (
    plan.bio !== undefined || plan.location !== undefined || plan.linkedin !== undefined || plan.portfolio !== undefined || plan.skills !== undefined ||
    plan.languages !== undefined || plan.certifications !== undefined ||
    plan.education.remove.length + plan.education.update.length + plan.education.create.length > 0 ||
    plan.experience.remove.length + plan.experience.update.length + plan.experience.create.length > 0
  );
}
