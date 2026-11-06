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
