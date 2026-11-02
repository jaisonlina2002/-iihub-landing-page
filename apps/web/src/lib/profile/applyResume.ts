import { getProfileSetup, saveProfileStep, type ParsedResume } from '../api/profileSetup';
import { describeFilled, mergeResume, type ResumeFilled } from './resume';

/**
 * Puts what an uploaded resume contains onto the saved profile.
 *
 * It only fills gaps (see mergeResume): nothing the person already wrote is
 * replaced. Each part is saved through the same step the editor uses, and only
 * the parts the resume actually added to are sent.
 */

export interface ApplyResumeResult {
  /** What was added to the profile; null when the resume had nothing new. */
  added: string | null;
  /** The parts that could not be saved, so the person can add them by hand. */
  failed: string[];
}

export async function applyResumeToProfile(parsed: ParsedResume): Promise<ApplyResumeResult> {
  const saved = await getProfileSetup();
  const { next, filled, total } = mergeResume(
    {
      location: saved.location,
      about: saved.about,
      linkedin: saved.linkedin,
      portfolio: saved.portfolio,
      skills: saved.skills,
      languages: saved.languages,
      education: saved.education,
      experience: saved.experience,
    },
    parsed,
  );
  if (total === 0) return { added: null, failed: [] };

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
      await saveProfileStep(1, { location: next.location.trim(), about: next.about.trim(), personas: saved.personas });
      done.details += aboutFields;
    } catch {
      failed.push('location and about');
    }
  }
  if (filled.education > 0 || filled.experience > 0) {
    await attempt(
      'education and work',
      () => saveProfileStep(2, { education: next.education, experience: next.experience }),
      ['education', 'experience'],
    );
  }
  if (filled.skills > 0 || filled.languages > 0 || linkFields > 0) {
    try {
      await saveProfileStep(3, {
        skills: next.skills,
        languages: next.languages.filter((language) => language.name.trim() !== ''),
        linkedin: next.linkedin.trim(),
        portfolio: next.portfolio.trim(),
      });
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
