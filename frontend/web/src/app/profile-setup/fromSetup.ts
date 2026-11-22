import type { ProfileSetupData } from "@/features/profile/api/profileSetup";
import { emptyEducation, emptyExperience } from "@/features/profile/entries";
import type { ProfileForm } from "./constants";

/** Puts a saved setup (from the server) into the form shape. */
export function fromSetup(data: ProfileSetupData): ProfileForm {
  return {
    username: data.username,
    location: data.location,
    dateOfBirth: data.dateOfBirth,
    about: data.about,
    avatarUrl: data.avatarUrl,
    personas: data.personas,
    education: data.education.length > 0 ? data.education : [emptyEducation()],
    experience:
      data.experience.length > 0 ? data.experience : [emptyExperience()],
    skills: data.skills,
    languages:
      data.languages.length > 0
        ? data.languages
        : [{ name: "", level: "Conversational" }],
    certifications: data.certifications,
    linkedin: data.linkedin,
    portfolio: data.portfolio,
  };
}
