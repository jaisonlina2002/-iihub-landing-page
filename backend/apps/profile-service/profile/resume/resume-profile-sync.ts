import type { ParsedEducation, ParsedExperience, ParsedResume } from './resume-parser';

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
  source?: string | null;
  resumeImportId?: string | null;
  reviewState?: string | null;
}

export interface ProfileExperienceRow {
  id: string;
  organisationName: string;
  title: string;
  startYear: number | null;
  startMonth: number | null;
  endYear: number | null;
  endMonth: number | null;
  source?: string | null;
  resumeImportId?: string | null;
  reviewState?: string | null;
}

export interface ProfileCertification {
  name: string;
  issuer: string;
  year: number | null;
  credential_url: string | null;
}

export type ProfileField =
  | 'bio'
  | 'location'
  | 'linkedin'
  | 'portfolio'
  | 'skills'
  | 'languages'
  | 'certifications';

export interface ReviewFieldRecord {
  field: ProfileField;
  value: unknown;
  reason: 'legacy' | 'earlier_resume';
  importId?: string;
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
  fieldSources?: Partial<Record<ProfileField, string>>;
  legacyFields?: ProfileField[];
  importId?: string;
}

export type EducationData = Omit<ProfileEducationRow, 'id' | 'source' | 'resumeImportId' | 'reviewState'>;
export type ExperienceData = Omit<ProfileExperienceRow, 'id' | 'source' | 'resumeImportId' | 'reviewState'>;

export interface SectionPlan<Data> {
  remove: string[];
  update: { id: string; data: Data; owner: 'resume' | 'manual' }[];
  adopt: string[];
  create: Data[];
  added: number;
  removed: number;
  corrected: number;
  skipped: number;
  preserved: number;
  total: number;
  skippedItems: unknown[];
}

export interface ResumeSyncPlan {
  bio?: string;
  location?: string;
  linkedin?: string;
  portfolio?: string;
  skills?: string[];
  languages?: { language: string; level: string }[];
  certifications?: ProfileCertification[];
  education: SectionPlan<EducationData>;
  experience: SectionPlan<ExperienceData>;
  ownedFields: ProfileField[];
  releasedFields: ProfileField[];
  clearFields: ProfileField[];
  reviewedFields: ReviewFieldRecord[];
  dataChanged: boolean;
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
  removed: number;
  corrected: number;
  preserved: { education: number; experience: number };
  adopted: number;
  review: { education: number; experience: number; fields: number };
  /** Found in the resume but over a profile limit, so not saved. */
  skipped: { skills: number; education: number; experience: number; certifications: number };
  skippedItems: {
    skills: string[];
    education: unknown[];
    experience: unknown[];
    certifications: unknown[];
  };
  skippedTruncated?: {
    skills: boolean;
    education: boolean;
    experience: boolean;
    certifications: boolean;
  };
}

export const emptyResumeSyncSummary = (): ResumeSyncSummary => ({
  education: 0,
  experience: 0,
  skills: 0,
  languages: 0,
  certifications: 0,
  details: 0,
  removed: 0,
  corrected: 0,
  preserved: { education: 0, experience: 0 },
  adopted: 0,
  review: { education: 0, experience: 0, fields: 0 },
  skipped: { skills: 0, education: 0, experience: 0, certifications: 0 },
  skippedItems: { skills: [], education: [], experience: [], certifications: [] },
});

export const REVIEW_ITEM_CAP = 50;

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

const experienceCorrectable = (row: ExperienceData, data: ExperienceData) =>
  experienceMatches(row, data) &&
  row.startMonth === data.startMonth &&
  row.endYear === data.endYear &&
  row.endMonth === data.endMonth;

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

const owned = (row: { source?: string | null }) => row.source === 'resume';

interface SectionRules<Data> {
  same: (row: Data, data: Data) => boolean;
  matches: (row: Data, data: Data) => boolean;
  correctable?: (row: Data, data: Data) => boolean;
  max: number;
}

function planSection<
  Row extends {
    id: string;
    source?: string | null;
    resumeImportId?: string | null;
    reviewState?: string | null;
  } & Data,
  Data,
>(
  rows: Row[],
  incoming: Data[],
  previous: Data[],
  currentImportId: string | null | undefined,
  rules: SectionRules<Data>,
): SectionPlan<Data> {
  const plan: SectionPlan<Data> = {
    remove: [], update: [], adopt: [], create: [], skippedItems: [],
    added: 0, removed: 0, corrected: 0, skipped: 0, preserved: 0, total: 0,
  };
  const legacy = (row: Row) => row.reviewState === 'review' && !row.resumeImportId;
  const manual = (row: Row) => row.source === 'manual' && row.reviewState !== 'review';
  const fromPrevious = (row: Row) =>
    owned(row) || (!manual(row) && previous.some((data) => rules.same(row, data)));
  const claimable = (row: Row) => owned(row) || legacy(row) || fromPrevious(row);
  const claimed = new Set<string>();

  if (incoming.length > 0) {
    for (const data of incoming) {
      const match = rows.find((row) =>
        !claimed.has(row.id) &&
        rules.matches(row, data) &&
        !(legacy(row) && !rules.same(row, data)),
      );
      if (match) {
        claimed.add(match.id);
        if (rules.same(match, data)) {
          if (claimable(match) && match.resumeImportId !== currentImportId) plan.adopt.push(match.id);
          continue;
        }
        if (claimable(match)) {
          plan.update.push({ id: match.id, data, owner: 'resume' });
          plan.corrected += 1;
        } else if (
          onlyAdds(match as unknown as Record<string, unknown>, data as unknown as Record<string, unknown>) ||
          rules.correctable?.(match, data)
        ) {
          plan.update.push({ id: match.id, data, owner: 'manual' });
          plan.corrected += 1;
        }
        continue;
      }
      if (plan.create.some((created) => rules.matches(created, data))) continue;
      plan.create.push(data);
    }

    for (const row of rows) {
      if (claimed.has(row.id)) continue;
      if (fromPrevious(row) && row.reviewState !== 'review') {
        plan.remove.push(row.id);
        plan.removed += 1;
      } else {
        plan.preserved += 1;
      }
    }

    const active = rows.filter((row) => row.reviewState !== 'review').length;
    const adoptedHidden = plan.adopt.filter((id) => {
      const row = rows.find((entry) => entry.id === id);
      return row ? legacy(row) : false;
    }).length;
    const room = rules.max - (active - plan.remove.length + adoptedHidden);
    if (plan.create.length > room) {
      const allowed = Math.max(0, room);
      plan.skippedItems = plan.create.slice(allowed);
      plan.skipped = plan.create.length - allowed;
      plan.create = plan.create.slice(0, allowed);
    }
  } else {
    plan.preserved = rows.length;
  }

  plan.added = plan.create.length;
  plan.total = rows.filter((row) => row.reviewState !== 'review').length - plan.remove.length + plan.create.length;
  return plan;
}

const skillKey = (skill: string) => skill.trim().replace(/\s+/g, ' ').toLowerCase();
const uniqueStrings = (values: string[]) => {
  const seen = new Set<string>();
  return values.filter((value) => {
    const key = skillKey(value);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};
const sameStringSet = (a: string[], b: string[]) => {
  const left = new Set(a.map(skillKey));
  const right = new Set(b.map(skillKey));
  return left.size === right.size && [...left].every((key) => right.has(key));
};
const certificationKey = (entry: ProfileCertification) => skillKey(`${entry.name}|${entry.issuer}|${entry.year ?? ''}`);
const sameCertifications = (a: ProfileCertification[], b: ProfileCertification[]) =>
  a.length === b.length && a.every((entry, index) => certificationKey(entry) === certificationKey(b[index]));

function fieldState(
  field: ProfileField,
  sources: Partial<Record<ProfileField, string>>,
  currentEqualsPrevious: boolean,
): { owned: boolean; released: boolean } {
  if (!sources[field]) return { owned: false, released: false };
  return currentEqualsPrevious
    ? { owned: true, released: false }
    : { owned: false, released: true };
}

export function planResumeSync(
  current: ProfileSnapshot,
  next: ParsedResume,
  previous: ParsedResume | null,
): ResumeSyncPlan {
  const summary: ResumeSyncSummary = {
    education: 0, experience: 0, skills: 0, languages: 0, certifications: 0, details: 0,
    removed: 0, corrected: 0, preserved: { education: 0, experience: 0 }, adopted: 0,
    review: { education: 0, experience: 0, fields: 0 },
    skipped: { skills: 0, education: 0, experience: 0, certifications: 0 },
    skippedItems: { skills: [], education: [], experience: [], certifications: [] },
  };
  const sources = current.fieldSources ?? {};
  const ownedFields: ProfileField[] = [];
  const releasedFields: ProfileField[] = [];
  const clearFields: ProfileField[] = [];
  const reviewedFields: ReviewFieldRecord[] = [];
  const reviewed = new Set<ProfileField>();
  let dataChanged = false;
  let removedSkills = 0;
  let removedCertifications = 0;

  const plan: ResumeSyncPlan = {
    education: { remove: [], update: [], adopt: [], create: [], skippedItems: [], added: 0, removed: 0, corrected: 0, skipped: 0, preserved: 0, total: 0 },
    experience: { remove: [], update: [], adopt: [], create: [], skippedItems: [], added: 0, removed: 0, corrected: 0, skipped: 0, preserved: 0, total: 0 },
    ownedFields,
    releasedFields,
    clearFields,
    reviewedFields,
    dataChanged: false,
    summary,
  };

  const reviewStateOf = (field: ProfileField): { legacy: boolean; reason: ReviewFieldRecord['reason']; importId?: string } => {
    if ((current.legacyFields ?? []).includes(field)) return { legacy: true, reason: 'legacy' };
    const importId = sources[field];
    if (importId && current.importId && importId !== current.importId) {
      return { legacy: true, reason: 'earlier_resume', importId };
    }
    return { legacy: false, reason: 'legacy' };
  };
  const remember = (field: ProfileField, value: unknown, reason: ReviewFieldRecord['reason'], importId?: string) => {
    if (reviewed.has(field)) return;
    reviewed.add(field);
    reviewedFields.push({ field, value, reason, importId });
    summary.review.fields += 1;
  };
  const collect = <T, D>(items: T[] | undefined, map: (item: T) => D | null, skipped?: unknown[]) =>
    (items ?? []).flatMap((item) => {
      const mapped = map(item);
      if (mapped) return [mapped];
      skipped?.push(item);
      return [];
    });

  const invalidEducation: unknown[] = [];
  const education = planSection(
    current.education,
    collect(next.education, educationData, invalidEducation),
    collect(previous?.education, educationData),
    current.importId,
    { same: sameEducation, matches: educationMatches, max: SYNC_LIMITS.EDUCATION },
  );
  plan.education = education;
  summary.education = education.added;
  summary.skipped.education = education.skipped;
  summary.skippedItems.education.push(...invalidEducation, ...education.skippedItems);
  summary.preserved.education = education.preserved;
  summary.adopted += education.adopt.length;
  summary.review.education = education.remove.length;

  const invalidExperience: unknown[] = [];
  const experience = planSection(
    current.experience,
    collect(next.experience, experienceData, invalidExperience),
    collect(previous?.experience, experienceData),
    current.importId,
    { same: sameExperience, matches: experienceMatches, correctable: experienceCorrectable, max: SYNC_LIMITS.EXPERIENCE },
  );
  plan.experience = experience;
  summary.experience = experience.added;
  summary.skipped.experience = experience.skipped;
  summary.skippedItems.experience.push(...invalidExperience, ...experience.skippedItems);
  summary.preserved.experience = experience.preserved;
  summary.adopted += experience.adopt.length;
  summary.review.experience = experience.remove.length;
  summary.removed = education.removed + experience.removed;
  summary.corrected = education.corrected + experience.corrected;

  const scalar = (
    field: 'bio' | 'location' | 'linkedin' | 'portfolio',
    currentValue: string | null,
    nextValue: string | null | undefined,
    max: number,
  ): { value?: string | null; changed: boolean } => {
    const nextText = nextValue?.trim().slice(0, max);
    const value = nextText || null;
    const state = reviewStateOf(field);
    if (state.legacy) {
      remember(field, currentValue, state.reason, state.importId);
      if (value) {
        ownedFields.push(field);
        summary.details += 1;
        return { value, changed: true };
      }
      return { value: null, changed: true };
    }
    if (!value || norm(value) === norm(currentValue)) return { changed: false };
    ownedFields.push(field);
    summary.details += 1;
    return { value, changed: true };
  };

  const about = scalar('bio', current.bio, next.about, SYNC_LIMITS.ABOUT);
  if (about.value !== undefined) plan.bio = about.value ?? undefined;
  if (about.value === null) clearFields.push('bio');
  dataChanged ||= about.changed;

  const location = scalar('location', current.location, next.location, SYNC_LIMITS.LOCATION);
  if (location.value !== undefined) plan.location = location.value ?? undefined;
  if (location.value === null) clearFields.push('location');
  dataChanged ||= location.changed;

  const linkedin = scalar('linkedin', current.linkedin, next.linkedin, SYNC_LIMITS.URL);
  if (linkedin.value !== undefined) plan.linkedin = linkedin.value ?? undefined;
  if (linkedin.value === null) clearFields.push('linkedin');
  dataChanged ||= linkedin.changed;

  const portfolio = scalar('portfolio', current.portfolio, next.portfolio, SYNC_LIMITS.URL);
  if (portfolio.value !== undefined) plan.portfolio = portfolio.value ?? undefined;
  if (portfolio.value === null) clearFields.push('portfolio');
  dataChanged ||= portfolio.changed;

  const rawSkills = (next.skills ?? []).map((skill) => skill.trim().replace(/\s+/g, ' '));
  const invalidSkills = rawSkills.filter((skill) => !skill || skill.length > SYNC_LIMITS.SKILL_LENGTH);
  const incomingSkills = uniqueStrings(rawSkills.filter((skill) => skill && skill.length <= SYNC_LIMITS.SKILL_LENGTH));
  summary.skipped.skills += invalidSkills.length;
  summary.skippedItems.skills.push(...invalidSkills);
  const previousSkills = uniqueStrings(previous?.skills ?? []);
  const skillsMatchPrevious = previousSkills.length > 0 && sameStringSet(current.skills, previousSkills);
  const skillsState = fieldState('skills', sources, skillsMatchPrevious);
  const skillsNeedClaim = !sources.skills && skillsMatchPrevious;
  const skillsReview = reviewStateOf('skills');
  if (!skillsReview.legacy && skillsState.released) releasedFields.push('skills');

  if (skillsReview.legacy) {
    remember('skills', current.skills, skillsReview.reason, skillsReview.importId);
    const saved = incomingSkills.slice(0, SYNC_LIMITS.SKILLS);
    const skipped = incomingSkills.slice(saved.length);
    summary.skipped.skills += skipped.length;
    summary.skippedItems.skills.push(...skipped);
    summary.skills = saved.length;
    summary.removed += current.skills.length;
    if (saved.length > 0) {
      plan.skills = saved;
      ownedFields.push('skills');
    } else {
      clearFields.push('skills');
    }
    dataChanged = true;
  } else if (incomingSkills.length > 0) {
    if (skillsState.owned) {
      const saved = incomingSkills.slice(0, SYNC_LIMITS.SKILLS);
      const skipped = incomingSkills.slice(saved.length);
      summary.skipped.skills += skipped.length;
      summary.skippedItems.skills.push(...skipped);
      const before = new Set(current.skills.map(skillKey));
      const after = new Set(saved.map(skillKey));
      removedSkills = current.skills.filter((skill) => !after.has(skillKey(skill))).length;
      summary.skills = saved.filter((skill) => !before.has(skillKey(skill))).length;
      if (!sameStringSet(saved, current.skills) || saved.length !== current.skills.length) {
        plan.skills = saved;
        dataChanged = true;
      }
      if (skillsNeedClaim || plan.skills) ownedFields.push('skills');
    } else {
      if (skillsNeedClaim) {
        ownedFields.push('skills');
      }
      const have = new Set(current.skills.map(skillKey));
      const added: string[] = [];
      for (const skill of incomingSkills) {
        const key = skillKey(skill);
        if (have.has(key)) continue;
        have.add(key);
        if (current.skills.length + added.length >= SYNC_LIMITS.SKILLS) {
          summary.skipped.skills += 1;
          summary.skippedItems.skills.push(skill);
          continue;
        }
        added.push(skill);
      }
      if (added.length > 0) {
        plan.skills = [...current.skills, ...added];
        summary.skills = added.length;
        dataChanged = true;
        ownedFields.push('skills');
      }
    }
  }

  const incomingLanguages: { language: string; level: string }[] = [];
  const languageKeys = new Set<string>();
  for (const entry of next.languages ?? []) {
    const name = entry.name?.trim();
    const key = skillKey(name ?? '');
    if (!name || languageKeys.has(key)) continue;
    languageKeys.add(key);
    incomingLanguages.push({ language: name, level: entry.level });
  }
  const previousLanguages = (previous?.languages ?? []).map((entry) => ({ language: entry.name, level: entry.level }));
  const languagesMatchPrevious = previousLanguages.length > 0 &&
    current.languages.length === previousLanguages.length &&
    current.languages.every((entry, index) => skillKey(entry.language) === skillKey(previousLanguages[index].language));
  const languagesState = fieldState('languages', sources, languagesMatchPrevious);
  const languagesNeedClaim = !sources.languages && languagesMatchPrevious;
  const languagesReview = reviewStateOf('languages');
  if (!languagesReview.legacy && languagesState.released) releasedFields.push('languages');
  if (languagesReview.legacy) {
    remember('languages', current.languages, languagesReview.reason, languagesReview.importId);
    const saved = incomingLanguages.slice(0, SYNC_LIMITS.LANGUAGES);
    if (saved.length > 0) {
      summary.removed += current.languages.length;
      plan.languages = saved;
      summary.languages = saved.length;
      ownedFields.push('languages');
    }
    dataChanged = true;
  } else if (incomingLanguages.length > 0) {
    if (languagesState.owned) {
      const saved = incomingLanguages.slice(0, SYNC_LIMITS.LANGUAGES);
      const before = new Set(current.languages.map((entry) => skillKey(entry.language)));
      summary.languages = saved.filter((entry) => !before.has(skillKey(entry.language))).length;
      if (JSON.stringify(saved) !== JSON.stringify(current.languages)) {
        plan.languages = saved;
        dataChanged = true;
      }
      if (languagesNeedClaim || plan.languages) ownedFields.push('languages');
    } else {
      const have = new Set(current.languages.map((entry) => skillKey(entry.language)));
      const added = incomingLanguages
        .filter((entry) => !have.has(skillKey(entry.language)))
        .slice(0, Math.max(0, SYNC_LIMITS.LANGUAGES - current.languages.length));
      if (added.length > 0) {
        plan.languages = [...current.languages, ...added];
        summary.languages = added.length;
        dataChanged = true;
        ownedFields.push('languages');
      }
    }
  }

  const incomingCertifications: ProfileCertification[] = [];
  const certKeys = new Set<string>();
  const certNames = new Set<string>();
  for (const entry of next.certifications ?? []) {
    const name = entry.name?.trim().slice(0, SYNC_LIMITS.CERTIFICATION_TEXT);
    if (!name) {
      summary.skippedItems.certifications.push(entry);
      continue;
    }
    const record: ProfileCertification = {
      name,
      issuer: entry.issuer?.trim().slice(0, SYNC_LIMITS.CERTIFICATION_TEXT) ?? '',
      year: entry.year ?? null,
      credential_url: null,
    };
    const key = certificationKey(record);
    const nameKey = skillKey(record.name);
    if (certKeys.has(key) || certNames.has(nameKey)) {
      summary.skippedItems.certifications.push(entry);
      continue;
    }
    certKeys.add(key);
    certNames.add(nameKey);
    incomingCertifications.push(record);
  }
  const previousCertifications = (previous?.certifications ?? []).map((entry) => ({
    name: entry.name?.trim().slice(0, SYNC_LIMITS.CERTIFICATION_TEXT) ?? '',
    issuer: entry.issuer?.trim().slice(0, SYNC_LIMITS.CERTIFICATION_TEXT) ?? '',
    year: entry.year ?? null,
    credential_url: null,
  })).filter((entry) => entry.name);
  const certsMatchPrevious = previousCertifications.length > 0 && sameCertifications(current.certifications, previousCertifications);
  const certState = fieldState('certifications', sources, certsMatchPrevious);
  const certsNeedClaim = !sources.certifications && certsMatchPrevious;
  const certReview = reviewStateOf('certifications');
  if (!certReview.legacy && certState.released) releasedFields.push('certifications');
  if (certReview.legacy) {
    remember('certifications', current.certifications, certReview.reason, certReview.importId);
    const saved = incomingCertifications.slice(0, SYNC_LIMITS.CERTIFICATIONS);
    const skipped = incomingCertifications.slice(saved.length);
    summary.skipped.certifications += skipped.length;
    summary.skippedItems.certifications.push(...skipped);
    summary.certifications = saved.length;
    if (saved.length > 0) {
      summary.removed += current.certifications.length;
      plan.certifications = saved;
      ownedFields.push('certifications');
    }
    dataChanged = true;
  } else if (incomingCertifications.length > 0) {
    if (certState.owned) {
      const saved = incomingCertifications.slice(0, SYNC_LIMITS.CERTIFICATIONS);
      const skipped = incomingCertifications.slice(saved.length);
      summary.skipped.certifications += skipped.length;
      summary.skippedItems.certifications.push(...skipped);
      const before = new Set(current.certifications.map(certificationKey));
      const after = new Set(saved.map(certificationKey));
      removedCertifications = current.certifications.filter((entry) => !after.has(certificationKey(entry))).length;
      summary.certifications = saved.filter((entry) => !before.has(certificationKey(entry))).length;
      if (!sameCertifications(saved, current.certifications) || saved.length !== current.certifications.length) {
        plan.certifications = saved;
        dataChanged = true;
      }
      if (certsNeedClaim || plan.certifications) ownedFields.push('certifications');
    } else {
      if (certsNeedClaim) ownedFields.push('certifications');
      const have = new Set(current.certifications.map(certificationKey));
      const haveNames = new Set(current.certifications.map((entry) => skillKey(entry.name)));
      const added: ProfileCertification[] = [];
      for (const entry of incomingCertifications) {
        const key = certificationKey(entry);
        const nameKey = skillKey(entry.name);
        if (have.has(key) || haveNames.has(nameKey)) continue;
        have.add(key);
        haveNames.add(nameKey);
        if (current.certifications.length + added.length >= SYNC_LIMITS.CERTIFICATIONS) {
          summary.skipped.certifications += 1;
          summary.skippedItems.certifications.push(entry);
          continue;
        }
        added.push(entry);
      }
      if (added.length > 0) {
        plan.certifications = [...current.certifications, ...added];
        summary.certifications = added.length;
        dataChanged = true;
        ownedFields.push('certifications');
      }
    }
  }

  dataChanged ||=
    education.create.length + education.update.length + education.remove.length + education.adopt.length +
    experience.create.length + experience.update.length + experience.remove.length + experience.adopt.length > 0;
  summary.removed += removedSkills + removedCertifications;
  summary.corrected = education.corrected + experience.corrected;
  const truncated = {
    skills: summary.skippedItems.skills.length > REVIEW_ITEM_CAP,
    education: summary.skippedItems.education.length > REVIEW_ITEM_CAP,
    experience: summary.skippedItems.experience.length > REVIEW_ITEM_CAP,
    certifications: summary.skippedItems.certifications.length > REVIEW_ITEM_CAP,
  };
  summary.skippedItems = {
    skills: summary.skippedItems.skills.slice(0, REVIEW_ITEM_CAP),
    education: summary.skippedItems.education.slice(0, REVIEW_ITEM_CAP),
    experience: summary.skippedItems.experience.slice(0, REVIEW_ITEM_CAP),
    certifications: summary.skippedItems.certifications.slice(0, REVIEW_ITEM_CAP),
  };
  if (Object.values(truncated).some(Boolean)) summary.skippedTruncated = truncated;
  plan.dataChanged = dataChanged;
  plan.ownedFields = [...new Set(ownedFields)];
  plan.releasedFields = [...new Set(releasedFields.filter((field) => !reviewed.has(field)))];

  return plan;
}

export function planChangesProfile(plan: ResumeSyncPlan): boolean {
  return (
    plan.dataChanged ||
    plan.education.remove.length + plan.education.update.length + plan.education.create.length + plan.education.adopt.length > 0 ||
    plan.experience.remove.length + plan.experience.update.length + plan.experience.create.length + plan.experience.adopt.length > 0 ||
    plan.ownedFields.length > 0 || plan.releasedFields.length > 0
  );
}
