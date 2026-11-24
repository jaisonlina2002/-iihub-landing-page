import { getProfileSetup, saveProfileStep, type ParsedResume, type ProfileSetupData } from './api/profileSetup';
import { EDUCATION_LEVELS, validateEducation, validateExperience, type EducationFields, type ExperienceFields } from './entries';
import { isValidUrl } from '@shared/validation/profileSetup';
import { describeFilled, mergeResume, type ResumeFilled } from './resume';

/**
 * Puts what an uploaded resume contains onto the saved profile.
 *
 * Suggestions are merged with the saved profile. An empty parse does not
 * send any profile writes.
 */

export interface ApplyResumeResult {
  /** What was added to the profile; null when the resume had nothing new. */
  added: string | null;
  /** The parts that could not be saved, so the person can add them by hand. */
  failed: string[];
}

export interface ResumeReview {
  details: { label: string; value: string }[];
  education: EducationFields[];
  experience: ExperienceFields[];
  skills: string[];
  languages: { name: string; level: string }[];
}

const PROFILE_REQUEST_TIMEOUT_MS = 15_000;
const PROFILE_SAVE_TIMEOUT_MS = 30_000;
const readProfile = () => getProfileSetup({ timeoutMs: PROFILE_REQUEST_TIMEOUT_MS, requireComplete: true });
const SAVE_OPTIONS = { timeoutMs: PROFILE_SAVE_TIMEOUT_MS, requireComplete: true };

function prepareReview(saved: ProfileSetupData, parsed: ParsedResume) {
  const { next, filled } = mergeResume(saved, parsed);
  const details = ([
    ['location', 'Location'],
    ['about', 'About'],
    ['linkedin', 'LinkedIn'],
    ['portfolio', 'Portfolio'],
  ] as const).flatMap(([key, label]) =>
    next[key] !== saved[key] ? [{ label, value: next[key] }] : [],
  );
  const review: ResumeReview = {
    details,
    education: filled.education ? next.education.slice(-filled.education) : [],
    experience: filled.experience ? next.experience.slice(-filled.experience) : [],
    skills: filled.skills ? next.skills.slice(-filled.skills) : [],
    languages: filled.languages ? next.languages.slice(-filled.languages) : [],
  };
  return { next, filled, review };
}

export async function reviewResume(parsed: ParsedResume): Promise<ResumeReview> {
  return prepareReview(await readProfile(), parsed).review;
}

export async function applyResumeToProfile(
  parsed: ParsedResume,
  reviewed: ResumeReview,
  deselected: ReadonlySet<string> = new Set(),
  edited: ResumeReview = reviewed,
): Promise<ApplyResumeResult> {
  const saved = await readProfile();
  const { review } = prepareReview(saved, parsed);
  if (JSON.stringify(review) !== JSON.stringify(reviewed)) {
    throw new Error('Your profile changed. Review the suggestions again before saving.');
  }
  const chosen: ResumeReview = {
    details: edited.details.filter((_, index) => !deselected.has(`details:${index}`)),
    education: edited.education.filter((_, index) => !deselected.has(`education:${index}`)),
    experience: edited.experience.filter((_, index) => !deselected.has(`experience:${index}`)),
    skills: edited.skills.filter((_, index) => !deselected.has(`skills:${index}`)),
    languages: edited.languages.filter((_, index) => !deselected.has(`languages:${index}`)),
  };
  if (Object.keys(review).some((key) => {
    const section = key as keyof ResumeReview;
    return edited[section].length !== review[section].length;
  }) || edited.details.some((item, index) => item.label !== review.details[index].label)) {
    throw new Error('Suggestions changed unexpectedly. Refresh and review them again.');
  }
  for (const detail of chosen.details) {
    const value = detail.value.trim();
    const max = detail.label === 'Location' ? 150 : detail.label === 'About' ? 3000 : 2048;
    if (!value || value.length > max || (['LinkedIn', 'Portfolio'].includes(detail.label) && !isValidUrl(value))) {
      throw new Error(`Please enter a valid ${detail.label}.`);
    }
  }
  for (const entry of chosen.education) {
    if (!entry.institution.trim() || !EDUCATION_LEVELS.some((level) => level === entry.level) ||
        entry.institution.trim().length > 200 || entry.degree.trim().length > 300 || entry.grade.trim().length > 50 ||
        [entry.start, ...(entry.current ? [] : [entry.end])].some((date) => date.month !== '' && !/^(?:[1-9]|1[0-2])$/.test(date.month)) ||
        Object.keys(validateEducation(entry)).length) {
      throw new Error('Please check the selected education details.');
    }
  }
  for (const entry of chosen.experience) {
    if (!entry.organisation.trim() || !entry.jobTitle.trim() || entry.organisation.trim().length > 200 ||
        entry.jobTitle.trim().length > 150 ||
        [entry.start, ...(entry.current ? [] : [entry.end])].some((date) => date.month !== '' && !/^(?:[1-9]|1[0-2])$/.test(date.month)) ||
        Object.keys(validateExperience(entry)).length) {
      throw new Error('Please check the selected work details.');
    }
  }
  const normalise = (value: string) => value.trim().replace(/\s+/g, ' ').toLowerCase();
  const entryKey = (...parts: string[]) => parts.map(normalise).join('|');
  const noDuplicates = (existing: string[], added: string[]) => {
    const seen = new Set(existing.map(normalise));
    return added.every((value) => {
      const key = normalise(value);
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  };
  if (!noDuplicates(saved.education.map((e) => entryKey(e.institution, e.start.year)), chosen.education.map((e) => entryKey(e.institution, e.start.year))) ||
      !noDuplicates(saved.experience.map((e) => entryKey(e.organisation, e.jobTitle, e.start.year)), chosen.experience.map((e) => entryKey(e.organisation, e.jobTitle, e.start.year))) ||
      !noDuplicates(saved.skills, chosen.skills) || chosen.skills.some((skill) => skill.trim().length > 50)) {
    throw new Error('Check selected suggestions for empty or duplicate entries.');
  }
  const next = {
    ...saved,
    skills: [...saved.skills, ...chosen.skills],
    languages: [...saved.languages, ...chosen.languages],
  };
  for (const detail of chosen.details) {
    if (detail.label === 'Location') next.location = detail.value;
    else if (detail.label === 'About') next.about = detail.value;
    else if (detail.label === 'LinkedIn') next.linkedin = detail.value;
    else if (detail.label === 'Portfolio') next.portfolio = detail.value;
  }
  const filled: ResumeFilled = {
    education: chosen.education.length,
    experience: chosen.experience.length,
    skills: chosen.skills.length,
    languages: chosen.languages.length,
    details: chosen.details.length,
  };
  const failed: string[] = [];
  const done: ResumeFilled = { education: 0, experience: 0, skills: 0, languages: 0, details: 0 };

  const attempt = async (label: string, run: () => Promise<unknown>, keep: Array<keyof ResumeFilled>) => {
    try {
      await run();
      for (const key of keep) done[key] = filled[key];
    } catch {
      failed.push(label);
    }
  };

  // Location and About me are saved by step 1; skills, languages and the two
  // links by step 3. Count a single field as added only if its step saved.
  const aboutFields = Number(next.location !== saved.location) + Number(next.about !== saved.about);
  const linkFields = Number(next.linkedin !== saved.linkedin) + Number(next.portfolio !== saved.portfolio);

  if (aboutFields > 0) {
    try {
      await saveProfileStep(1, {
        ...(next.location !== saved.location ? { location: next.location.trim() } : {}),
        ...(next.about !== saved.about ? { about: next.about.trim() } : {}),
      }, SAVE_OPTIONS);
      done.details += aboutFields;
    } catch {
      failed.push('location and about');
    }
  }
  if (filled.education || filled.experience) {
    await attempt(
      'education and work',
      () => saveProfileStep(2, { education: chosen.education, experience: chosen.experience, appendOnly: true }, SAVE_OPTIONS),
      ['education', 'experience'],
    );
  }
  if (filled.skills || filled.languages || linkFields) {
    try {
      await saveProfileStep(3, {
        ...(filled.skills ? { skills: next.skills } : {}),
        ...(filled.languages ? { languages: next.languages.filter((language) => language.name.trim() !== '') } : {}),
        ...(next.linkedin !== saved.linkedin ? { linkedin: next.linkedin.trim() } : {}),
        ...(next.portfolio !== saved.portfolio ? { portfolio: next.portfolio.trim() } : {}),
      }, SAVE_OPTIONS);
      done.skills = filled.skills;
      done.languages = filled.languages;
      done.details += linkFields;
    } catch {
      failed.push('skills and links');
    }
  }

  const added = describeFilled(done);
  return { added: added || null, failed };
}
