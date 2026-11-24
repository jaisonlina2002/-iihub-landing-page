/**
 * Which profile sections the owner shows to other users: a per-section
 * "Show to other users: ON/OFF" switch (About, Skills, Education, Experience,
 * Certifications), set in Settings and honoured everywhere a profile renders.
 *
 * Until the profile API can carry the preference, it lives in this browser
 * (like the NDA ledger in lib/posts/nda.ts): the owner's own panel always
 * shows every section with a Public/Hidden indicator, and panels rendering
 * someone else's profile drop the sections the stored preference hides.
 * When the API gains the field, readSectionVisibility gains a server copy.
 */

export type VisibilitySection =
  | "about"
  | "skills"
  | "education"
  | "experience"
  | "certifications";

export type SectionVisibility = Record<VisibilitySection, boolean>;

export const VISIBILITY_SECTIONS: readonly {
  key: VisibilitySection;
  label: string;
  hint: string;
}[] = [
  { key: "about", label: "About Me", hint: "Your bio and what you are building." },
  { key: "skills", label: "Skills & Links", hint: "Skills, languages, LinkedIn and portfolio." },
  { key: "education", label: "Education", hint: "Schools, colleges and degrees." },
  { key: "experience", label: "Work Experience", hint: "Jobs, internships and projects." },
  { key: "certifications", label: "Certifications", hint: "Courses, licences and awards." },
];

export const DEFAULT_SECTION_VISIBILITY: SectionVisibility = {
  about: true,
  skills: true,
  education: true,
  experience: true,
  certifications: true,
};

const STORAGE_KEY = "iihub:profile:section-visibility";

/** Fired whenever a toggle changes, so open panels re-render at once. */
export const SECTION_VISIBILITY_EVENT = "iihub:section-visibility-changed";

function readAll(): SectionVisibility {
  if (typeof window === "undefined") return { ...DEFAULT_SECTION_VISIBILITY };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SECTION_VISIBILITY };
    const parsed: unknown = JSON.parse(raw);
    if (parsed === null || typeof parsed !== "object") return { ...DEFAULT_SECTION_VISIBILITY };
    const record = parsed as Record<string, unknown>;
    const merged = { ...DEFAULT_SECTION_VISIBILITY };
    for (const { key } of VISIBILITY_SECTIONS) {
      if (typeof record[key] === "boolean") merged[key] = record[key] as boolean;
    }
    return merged;
  } catch {
    return { ...DEFAULT_SECTION_VISIBILITY };
  }
}

function writeAll(value: SectionVisibility): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
  } catch {
    // Private mode or a full quota: the toggles still work for this session.
  }
}

/** The stored ON/OFF state of every section. */
export function readSectionVisibility(): SectionVisibility {
  return readAll();
}

/** Is this section shown to other users? Defaults to ON. */
export function isSectionPublic(section: VisibilitySection): boolean {
  return readAll()[section];
}

/** Persists one section's switch and tells the open panels. */
export function setSectionPublic(section: VisibilitySection, isPublic: boolean): SectionVisibility {
  const next = { ...readAll(), [section]: isPublic };
  writeAll(next);
  if (typeof window !== "undefined") window.dispatchEvent(new Event(SECTION_VISIBILITY_EVENT));
  return next;
}
