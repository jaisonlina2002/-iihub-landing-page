export const MAX_SKILLS = 30;
export const MAX_LANGUAGES = 15;
export const MAX_ABOUT = 3000;

export const usernameRegex = /^[a-z][a-z0-9._]{2,29}$/;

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

export function isValidUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}