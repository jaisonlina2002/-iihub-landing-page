import {
  Briefcase,
  FlaskConical,
  GraduationCap,
  Laptop,
  Star,
  type LucideIcon,
} from "lucide-react";

/** One persona's display metadata: icon and properly-cased label. */
export interface PersonaMeta {
  label: string;
  Icon: LucideIcon;
}

/**
 * The personas the profile setup stores (lower- or mixed-case whatever the
 * person typed). One place maps them to a consistent icon + label everywhere
 * a persona is printed: the profile drawer (own and other), the feed card
 * and the setup screens. Lookup is case-insensitive; unknown personas get
 * sentence-case and a generic icon rather than disappearing.
 */
const PERSONA_META: Record<string, PersonaMeta> = {
  student: { label: "Student", Icon: GraduationCap },
  researcher: { label: "Researcher", Icon: FlaskConical },
  employee: { label: "Employee", Icon: Briefcase },
  mentor: { label: "Mentor", Icon: Star },
  freelancer: { label: "Freelancer", Icon: Laptop },
};

/** Capitalise each word, e.g. "team lead" -> "Team Lead". */
function sentenceCase(text: string): string {
  return text
    .trim()
    .split(/\s+/)
    .map((word) => (word.length > 0 ? word[0].toUpperCase() + word.slice(1).toLowerCase() : word))
    .join(" ");
}

export function personaMeta(role: string): PersonaMeta {
  const key = role.trim().toLowerCase();
  return PERSONA_META[key] ?? { label: sentenceCase(role), Icon: Briefcase };
}

/** Just what personaLine reads from a profile. */
export interface PersonaProfile {
  personas: string[];
  education: { institution: string; current?: boolean }[];
  experience: { organisation: string; jobTitle?: string; current?: boolean }[];
}

/** The entry marked current, else the first one that names a place. */
function pick<T>(list: T[], name: (item: T) => string, current: (item: T) => boolean | undefined): T | null {
  const named = list.filter((item) => name(item).trim() !== "");
  return named.find((item) => current(item) === true) ?? named[0] ?? null;
}

/**
 * The one line under a person's name that says where they are, worded for
 * their primary persona (the first one they picked):
 *
 *   student      Studying at Bishop Heber College
 *   employee     Working at Infosys
 *   researcher   Researching at IISc Bengaluru
 *   mentor       Mentor · Senior Engineer at Zoho
 *   freelancer   Freelancer · UI Designer
 *   none / other the current job, else the college
 *
 * Null when the profile has nothing to say it with.
 */
export function personaLine(profile: PersonaProfile): string | null {
  const school = pick(profile.education ?? [], (e) => e.institution, (e) => e.current);
  const job = pick(profile.experience ?? [], (e) => e.organisation, (e) => e.current);
  const college = school?.institution.trim() ?? "";
  const company = job?.organisation.trim() ?? "";
  const title = job?.jobTitle?.trim() ?? "";
  const primary = (profile.personas?.[0] ?? "").trim().toLowerCase();

  switch (primary) {
    case "student":
      return college ? `Studying at ${college}` : null;
    case "employee":
      return company ? `Working at ${company}` : null;
    case "researcher":
      return company || college ? `Researching at ${company || college}` : null;
    case "mentor":
      if (company) return `Mentor · ${title ? `${title} at ` : ""}${company}`;
      return college ? `Mentor · ${college}` : null;
    case "freelancer":
      if (title) return `Freelancer · ${title}`;
      return company ? `Freelancing with ${company}` : "Open to freelance work";
    default:
      if (company && job?.current) return `Working at ${company}`;
      if (college) return `${school?.current ? "Studying" : "Studied"} at ${college}`;
      return company ? `Worked at ${company}` : null;
  }
}
