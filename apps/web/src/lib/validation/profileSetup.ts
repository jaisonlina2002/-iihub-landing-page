export const MAX_SKILLS = 30;
export const MAX_LANGUAGES = 15;
export const MAX_ABOUT = 3000;

export const usernameRegex = /^[a-z][a-z0-9._]{2,29}$/;

export function getVisibleBlocks(personas: string[]) {
  const has = (p: string) => personas.includes(p);
  return {
    education: has("Student") || has("Researcher"),
    experience:
      has("Researcher") || has("Employee") || has("Mentor") || has("Freelancer"),
  };
}

export function hasBackgroundStep(personas: string[]) {
  const { education, experience } = getVisibleBlocks(personas);
  return education || experience;
}

// Step 2 is skipped when no relevant persona is selected.
export function getNextStep(step: number, personas: string[]) {
  if (step >= 3) return 3;
  if (step === 1 && !hasBackgroundStep(personas)) return 3;
  return step + 1;
}

export function getPrevStep(step: number, personas: string[]) {
  if (step <= 1) return 1;
  if (step === 3 && !hasBackgroundStep(personas)) return 1;
  return step - 1;
}

// Returns an error message, or null if valid. Empty is allowed (optional).
export function validateUsername(value: string): string | null {
  const v = value.trim();
  if (v === "") return null;
  return usernameRegex.test(v)
    ? null
    : "Use 3–30 characters, start with a letter, and use only a-z, 0-9, dot or underscore.";
}

export function canAddSkill(
  skills: string[],
  value: string
): { ok: boolean; reason?: "empty" | "limit" | "duplicate" } {
  const v = value.trim().toLowerCase();
  if (!v) return { ok: false, reason: "empty" };
  if (skills.length >= MAX_SKILLS) return { ok: false, reason: "limit" };
  if (skills.some((s) => s.toLowerCase() === v))
    return { ok: false, reason: "duplicate" };
  return { ok: true };
}

export function canAddLanguage(count: number) {
  return count < MAX_LANGUAGES;
}

export function isAboutWithinLimit(text: string) {
  return text.length <= MAX_ABOUT;
}

export function isValidYearRange(start: string, end: string) {
  if (!start || !end) return true;
  return Number(end) >= Number(start);
}

// Experience end year can be a 4-digit year or "now".
export function validateExperienceEnd(
  end: string,
  start: string
): string | null {
  const e = end.trim().toLowerCase();
  if (e === "") return null;
  if (e === "now") return null;
  if (!/^\d{4}$/.test(e)) return 'Enter a 4-digit year or "now".';
  if (start && Number(e) < Number(start))
    return "End year cannot be before the start year.";
  return null;
}

export function isValidUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}