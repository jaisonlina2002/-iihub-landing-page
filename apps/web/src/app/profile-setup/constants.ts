import type {
  EducationFields,
  ExperienceFields,
} from "@/lib/profile/entries";

/** Everything the profile setup form holds, across its three steps. */
export interface ProfileForm {
  username: string;
  location: string;
  about: string;
  /** A small image data URL or an https link; "" = no picture. */
  avatarUrl: string;
  personas: string[];
  education: EducationFields[];
  experience: ExperienceFields[];
  skills: string[];
  languages: { name: string; level: string }[];
  linkedin: string;
  portfolio: string;
  visibility: string;
}

export type PatchForm = (partial: Partial<ProfileForm>) => void;

/** Field errors by key, for example "username" or "edu.0.institution". */
export type FormErrors = Record<string, string>;

export const PERSONAS = [
  "Student",
  "Researcher",
  "Employee",
  "Mentor",
  "Freelancer",
];

export const LANGUAGE_LEVELS = ["Basic", "Conversational", "Fluent", "Native"];

export const VISIBILITY_OPTIONS = [
  {
    value: "Public",
    hint: "Anyone on the platform can see your profile.",
  },
  {
    value: "College-only",
    hint: "Only people from your college can see your profile.",
  },
  {
    value: "Restricted",
    hint: "Only people you approve can see your profile.",
  },
];

export const PERSONA_ICONS: Record<string, string> = {
  Student:
    "M12 3 1 9l11 6 9-4.9V17h2V9L12 3zM5 13.2v3.5c0 1.7 3.1 3.3 7 3.3s7-1.6 7-3.3v-3.5l-7 3.8-7-3.8z",
  Researcher:
    "M9 2v2h1v5.5L4.6 18.6A2 2 0 0 0 6.3 21.5h11.4a2 2 0 0 0 1.7-2.9L14 9.5V4h1V2H9z",
  Employee:
    "M9 3h6a2 2 0 0 1 2 2v2h3a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2h3V5a2 2 0 0 1 2-2zm0 2v2h6V5H9z",
  Mentor:
    "M12 2 9.2 8.6 2 9.3l5.5 4.8L5.8 21 12 17.3 18.2 21l-1.7-6.9L22 9.3l-7.2-.7L12 2z",
  Freelancer:
    "M4 5h16a1 1 0 0 1 1 1v10H3V6a1 1 0 0 1 1-1zM1 17h22v1.5a1.5 1.5 0 0 1-1.5 1.5h-19A1.5 1.5 0 0 1 1 18.5V17z",
};

export const SKILL_SUGGESTIONS = [
  "Python",
  "Machine Learning",
  "IoT",
  "Embedded Systems",
  "Data Analysis",
  "UI/UX Design",
  "Research Writing",
  "Public Speaking",
  "Project Management",
  "Product Design",
];

export const LANGUAGE_SUGGESTIONS = [
  "English",
  "Hindi",
  "Tamil",
  "Telugu",
  "Malayalam",
  "Kannada",
  "Bengali",
  "Marathi",
];

export const MAX_ENTRIES = 10;
