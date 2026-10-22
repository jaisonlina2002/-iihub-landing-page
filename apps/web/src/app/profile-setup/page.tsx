"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { LogoMark } from "@/components/auth/LoginView";
import { MESH_BG, MeshOrbs } from "@/components/auth/MeshBackground";
import { fitAvatar } from "@/lib/image/avatar";
import ProfilePreview from "./ProfilePreview";
import {
  usernameRegex,
  isValidUrl,
  getVisibleBlocks,
} from "../../lib/validation/profileSetup";
import {
  saveProfileStep,
  checkUsername,
  getProfileSetup,
  type ProfileSetupData,
} from "../../lib/api/profileSetup";

const personas = [
  "Student",
  "Researcher",
  "Employee",
  "Mentor",
  "Freelancer",
];

const educationLevels = [
  "School",
  "Higher secondary",
  "Diploma",
  "Bachelor",
  "Master",
  "PhD",
];

const languageLevels = ["Basic", "Conversational", "Fluent", "Native"];
const visibilityOptions = [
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

const personaIcons: Record<string, string> = {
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

const skillSuggestions = [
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

const languageSuggestions = [
  "English",
  "Hindi",
  "Tamil",
  "Telugu",
  "Malayalam",
  "Kannada",
  "Bengali",
  "Marathi",
];

const SLIDE_CSS = `
@keyframes ps-in-fwd { from { opacity: 0; transform: translateX(28px); } to { opacity: 1; transform: none; } }
@keyframes ps-in-back { from { opacity: 0; transform: translateX(-28px); } to { opacity: 1; transform: none; } }
.ps-fwd { animation: ps-in-fwd 0.3s ease-out both; }
.ps-back { animation: ps-in-back 0.3s ease-out both; }
.ps-root button:not(:disabled), .ps-root label { cursor: pointer; }
@media (prefers-reduced-motion: reduce) { .ps-fwd, .ps-back { animation: none; } }
`;

type UsernameStatus = "idle" | "checking" | "available" | "taken";

const baseInput =
  "h-11 w-full rounded-xl border bg-white px-3.5 text-sm text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 hover:border-slate-400 focus:ring-4";

function inputClass(error?: string) {
  return `${baseInput} ${
    error
      ? "border-rose-400 focus:border-rose-500 focus:ring-rose-100"
      : "border-slate-300 focus:border-brand-navy focus:ring-brand-navy/10"
  }`;
}

const labelClass = "mb-1.5 block text-[13px] font-semibold text-slate-700";

function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p role="alert" className="mt-1.5 flex items-center gap-1 text-xs font-medium text-rose-600">
      <svg viewBox="0 0 20 20" className="h-3.5 w-3.5 shrink-0" fill="currentColor" aria-hidden="true">
        <path fillRule="evenodd" clipRule="evenodd" d="M10 18a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM9.25 6.5a.75.75 0 0 1 1.5 0v4a.75.75 0 0 1-1.5 0v-4zm.75 7.75a.9.9 0 1 0 0-1.8.9.9 0 0 0 0 1.8z" />
      </svg>
      {message}
    </p>
  );
}

export default function ProfileSetupPage() {
  const router = useRouter();

  const [step, setStep] = useState(1);
  const [direction, setDirection] = useState<"fwd" | "back">("fwd");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  // Step 1
  const [username, setUsername] = useState("");
  // The username already saved on the server (not checked for "taken").
  const [savedUsername, setSavedUsername] = useState("");
  const [usernameStatus, setUsernameStatus] =
    useState<UsernameStatus>("idle");
  const [location, setLocation] = useState("");
  const [about, setAbout] = useState("");
  // Profile picture: a data URL the browser built, or an https link (Google).
  const [avatarUrl, setAvatarUrl] = useState("");
  // Only sent when the person changed it, so a failed load can never clear it.
  const [avatarTouched, setAvatarTouched] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const avatarInput = useRef<HTMLInputElement>(null);
  // True only for the development design preview (see the effect below).
  const previewMode = useRef(false);
  const [selectedPersonas, setSelectedPersonas] = useState<string[]>([]);

  // Step 2 - education
  const [institution, setInstitution] = useState("");
  const [level, setLevel] = useState("");
  const [degree, setDegree] = useState("");
  const [educationStart, setEducationStart] = useState("");
  const [educationEnd, setEducationEnd] = useState("");
  const [grade, setGrade] = useState("");

  // Step 2 - experience
  const [organisation, setOrganisation] = useState("");
  const [jobTitle, setJobTitle] = useState("");
  const [experienceStart, setExperienceStart] = useState("");
  const [experienceEnd, setExperienceEnd] = useState("");

  // Step 3
  const [skills, setSkills] = useState<string[]>([]);
  const [skillInput, setSkillInput] = useState("");
  const [languages, setLanguages] = useState<
    { name: string; level: string }[]
  >([{ name: "", level: "Conversational" }]);
  const [linkedin, setLinkedin] = useState("");
  const [portfolio, setPortfolio] = useState("");
  const [visibility, setVisibility] = useState("Public");

  const hasStudent = selectedPersonas.includes("Student");
  const hasResearcher = selectedPersonas.includes("Researcher");
  const hasEmployee = selectedPersonas.includes("Employee");
  const hasMentor = selectedPersonas.includes("Mentor");
  const hasFreelancer = selectedPersonas.includes("Freelancer");

  // Which blocks to show in step 2 (rules live in lib/validation/profileSetup)
  const { education: showEducation, experience: showExperience } =
    getVisibleBlocks(selectedPersonas);

  // No persona selected: step 2 is skipped
  const hasBackgroundStep = showEducation || showExperience;

  const experienceHeading = hasMentor
    ? "Current role"
    : hasFreelancer
      ? "What you do"
      : "Work experience";

  // Education wording depends on the persona
  const educationText = hasStudent
    ? {
        institutionPlaceholder: "Name of your school or college",
        degreePlaceholder: "Degree, course or field of study",
      }
    : {
        institutionPlaceholder: "University or research institute",
        degreePlaceholder: "Degree or research field",
      };

  // Experience wording depends on the persona
  const experienceText = hasMentor
    ? {
        orgLabel: "Where do you work?",
        orgPlaceholder: "Current organisation",
        titleLabel: "Your current role",
        titlePlaceholder: "Current designation",
      }
    : hasFreelancer
      ? {
          orgLabel: "Business or main client",
          orgPlaceholder: "Business name or main client",
          titleLabel: "What service do you provide?",
          titlePlaceholder: "Service or specialisation",
        }
      : hasResearcher && !hasEmployee
        ? {
            orgLabel: "Lab or institute",
            orgPlaceholder: "Lab or research institute",
            titleLabel: "Research role",
            titlePlaceholder: "Your research position",
          }
        : {
            orgLabel: "Company",
            orgPlaceholder: "Company or organisation name",
            titleLabel: "Job title",
            titlePlaceholder: "Your job title",
          };

  // Skills wording depends on the persona
  const skillsLabel = hasMentor
    ? "What can you mentor in?"
    : hasFreelancer
      ? "Services you offer"
      : "Key skills";

  const skillPlaceholder = hasMentor
    ? "Add a topic you can mentor in"
    : hasFreelancer
      ? "Add a service you offer"
      : "Add a skill";

  const wordCount =
    about.trim() === "" ? 0 : about.trim().split(/\s+/).length;

  const initials = (username.trim() || "U").slice(0, 2).toUpperCase();

  // Puts the saved setup (from the server) into the form fields.
  function applySetup(data: ProfileSetupData) {
    setUsername(data.username);
    setSavedUsername(data.username);
    setLocation(data.location);
    setAbout(data.about);
    setAvatarUrl(data.avatarUrl);
    setSelectedPersonas(data.personas);

    setInstitution(data.education?.institution ?? "");
    setLevel(data.education?.level ?? "");
    setDegree(data.education?.degree ?? "");
    setEducationStart(data.education?.startYear ?? "");
    setEducationEnd(data.education?.endYear ?? "");
    setGrade(data.education?.grade ?? "");

    setOrganisation(data.experience?.organisation ?? "");
    setJobTitle(data.experience?.jobTitle ?? "");
    setExperienceStart(data.experience?.startYear ?? "");
    setExperienceEnd(data.experience?.endYear ?? "");

    setSkills(data.skills);
    setLanguages(
      data.languages.length > 0
        ? data.languages
        : [{ name: "", level: "Conversational" }]
    );
    setLinkedin(data.linkedin);
    setPortfolio(data.portfolio);
    setVisibility(data.visibility);
  }

  // On page load: show the values that were saved earlier.
  useEffect(() => {
    let cancelled = false;

    // Design preview (development only): /profile-setup?preview=1&step=2
    // opens any step with sample personas and never calls the API, so every
    // screen can be reviewed without a signed-in session.
    if (process.env.NODE_ENV !== "production") {
      const params = new URLSearchParams(window.location.search);
      if (params.get("preview") === "1") {
        previewMode.current = true;
        const wanted = Number(params.get("step"));
        setStep(wanted >= 1 && wanted <= 3 ? wanted : 1);
        setSelectedPersonas(
          (params.get("personas") ?? "Student,Mentor")
            .split(",")
            .filter((persona) => personas.includes(persona))
        );
        return;
      }
    }

    async function loadSaved() {
      try {
        const data = await getProfileSetup();
        if (!cancelled) applySetup(data);
      } catch {
        // First visit or not signed in yet: start with an empty form.
      }
    }

    loadSaved();
    return () => {
      cancelled = true;
    };
  }, []);

  // Live username availability check (waits 500ms after typing stops)
  useEffect(() => {
    const value = username.trim();

    // Empty, invalid, or the person's own saved username: no check needed.
    if (!value || !usernameRegex.test(value) || value === savedUsername) {
      setUsernameStatus("idle");
      return;
    }

    let cancelled = false;
    setUsernameStatus("checking");

    const timer = setTimeout(async () => {
      try {
        const result = await checkUsername(value);
        if (!cancelled) {
          setUsernameStatus(result.available ? "available" : "taken");
        }
      } catch {
        if (!cancelled) setUsernameStatus("idle");
      }
    }, 500);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [username, savedUsername]);

  // Remembers which way the person moved, so the next screen slides in from
  // the matching side.
  function moveTo(next: number) {
    setDirection(next > step ? "fwd" : "back");
    setStep(next);
  }

  async function chooseAvatar(file: File | undefined) {
    if (!file) return;
    setAvatarError(null);
    setAvatarBusy(true);
    try {
      setAvatarUrl(await fitAvatar(file));
      setAvatarTouched(true);
    } catch (error) {
      setAvatarError(
        error instanceof Error ? error.message : "We could not use that image."
      );
    } finally {
      setAvatarBusy(false);
      // Lets the same file be picked again after a removal.
      if (avatarInput.current) avatarInput.current.value = "";
    }
  }

  function removeAvatar() {
    setAvatarUrl("");
    setAvatarTouched(true);
    setAvatarError(null);
  }

  function clearError(key: string) {
    setErrors((current) => {
      if (!current[key]) return current;
      const next = { ...current };
      delete next[key];
      return next;
    });
  }

  function togglePersona(persona: string) {
    setSelectedPersonas((current) =>
      current.includes(persona)
        ? current.filter((item) => item !== persona)
        : [...current, persona]
    );
  }

  function addSkill() {
    const value = skillInput.trim();
    if (!value) return;

    if (skills.length >= 30) {
      setErrors((current) => ({
        ...current,
        skills: "You can add up to 30 skills.",
      }));
      return;
    }

    if (skills.some((skill) => skill.toLowerCase() === value.toLowerCase())) {
      setErrors((current) => ({
        ...current,
        skills: "You have already added this skill.",
      }));
      return;
    }

    setSkills([...skills, value]);
    setSkillInput("");
    clearError("skills");
  }

  // One-click skill from the suggestions row.
  function addSuggestedSkill(name: string) {
    if (skills.length >= 30) return;
    if (skills.some((skill) => skill.toLowerCase() === name.toLowerCase())) return;
    setSkills([...skills, name]);
    clearError("skills");
  }

  // One-click language: fills an empty row if there is one, otherwise adds a row.
  function addSuggestedLanguage(name: string) {
    if (languages.some((language) => language.name.toLowerCase() === name.toLowerCase())) return;
    const emptyIndex = languages.findIndex((language) => language.name.trim() === "");
    if (emptyIndex !== -1) {
      updateLanguage(emptyIndex, "name", name);
      return;
    }
    if (languages.length >= 15) return;
    setLanguages((current) => [...current, { name, level: "Conversational" }]);
  }

  function updateLanguage(
    index: number,
    field: "name" | "level",
    value: string
  ) {
    setLanguages((current) =>
      current.map((language, i) =>
        i === index ? { ...language, [field]: value } : language
      )
    );
  }

  function removeLanguage(index: number) {
    setLanguages((current) =>
      current.length === 1
        ? [{ name: "", level: "Conversational" }]
        : current.filter((_, i) => i !== index)
    );
  }

  function validateStep1() {
    const newErrors: Record<string, string> = {};
    const value = username.trim();

    // Nothing is compulsory, so an empty username is allowed.
    if (value !== "" && !usernameRegex.test(value)) {
      newErrors.username =
        "Use 3–30 characters, start with a letter, and use only a-z, 0-9, dot or underscore.";
    } else if (value !== "" && usernameStatus === "taken") {
      newErrors.username = "This username is already taken.";
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  }

  function validateStep2() {
    const newErrors: Record<string, string> = {};

    if (showEducation) {
      const anyEducation =
        institution.trim() ||
        level ||
        degree.trim() ||
        educationStart ||
        educationEnd ||
        grade.trim();

      // The server needs institution and level whenever education is sent.
      if (anyEducation && !institution.trim()) {
        newErrors.institution = "Enter the institution name.";
      }
      if (anyEducation && !level) {
        newErrors.level = "Select your education level.";
      }

      if (educationStart && educationEnd) {
        if (Number(educationEnd) < Number(educationStart)) {
          newErrors.educationEnd = "End year cannot be before the start year.";
        }
      }
    }

    if (showExperience) {
      const anyExperience =
        organisation.trim() ||
        jobTitle.trim() ||
        experienceStart ||
        experienceEnd.trim();

      // The server needs organisation and title whenever experience is sent.
      if (anyExperience && !organisation.trim()) {
        newErrors.organisation = `Enter this: ${experienceText.orgLabel}`;
      }
      if (anyExperience && !jobTitle.trim()) {
        newErrors.jobTitle = `Enter this: ${experienceText.titleLabel}`;
      }

      if (experienceEnd.trim() !== "") {
        const end = experienceEnd.trim().toLowerCase();
        const isNow = end === "now";
        const isYear = /^\d{4}$/.test(end);

        if (!isNow && !isYear) {
          newErrors.experienceEnd = 'Enter a 4-digit year or "now".';
        } else if (
          isYear &&
          experienceStart &&
          Number(end) < Number(experienceStart)
        ) {
          newErrors.experienceEnd = "End year cannot be before the start year.";
        }
      }
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  }

  function validateStep3() {
    const newErrors: Record<string, string> = {};

    if (linkedin.trim() !== "" && !isValidUrl(linkedin.trim())) {
      newErrors.linkedin = "Enter a valid link starting with https://";
    }
    if (portfolio.trim() !== "" && !isValidUrl(portfolio.trim())) {
      newErrors.portfolio = "Enter a valid link starting with https://";
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  }

  // Builds the payload for one step. Hidden blocks (deselected personas)
  // are NOT sent, so the server keeps their old data.
  // Empty text is sent as "" so the server clears the old value.
  function buildPayload(currentStep: number) {
    if (currentStep === 1) {
      return {
        // Empty username is not sent (it would count as a username change).
        username: username.trim() || undefined,
        location: location.trim(),
        about: about.trim(),
        // "" removes the picture; undefined leaves it as saved.
        avatarUrl: avatarTouched ? avatarUrl : undefined,
        personas: selectedPersonas,
      };
    }

    if (currentStep === 2) {
      return {
        education: showEducation
          ? {
              institution: institution.trim() || undefined,
              level: level || undefined,
              degree: degree.trim(),
              startYear: educationStart ? Number(educationStart) : undefined,
              endYear: educationEnd ? Number(educationEnd) : undefined,
              grade: grade.trim(),
            }
          : undefined,
        experience: showExperience
          ? {
              organisation: organisation.trim() || undefined,
              jobTitle: jobTitle.trim() || undefined,
              startYear: experienceStart ? Number(experienceStart) : undefined,
              endYear: experienceEnd.trim() || undefined,
            }
          : undefined,
      };
    }

    return {
      skills,
      languages: languages.filter((language) => language.name.trim() !== ""),
      linkedin: linkedin.trim(),
      portfolio: portfolio.trim(),
      visibility,
    };
  }

  // Saves one step. Returns true when it worked, false when it failed.
  // The finally block always runs, so the button never gets stuck on
  // "Saving...".
  async function saveStep(currentStep: number): Promise<boolean> {
    if (previewMode.current) return true; // design preview: nothing is saved
    setSaving(true);
    setSaveError(null);
    try {
      const payload = buildPayload(currentStep);
      const saved = await saveProfileStep(currentStep as 1 | 2 | 3, payload);
      applySetup(saved); // reload the form from the server response
      return true;
    } catch (error) {
      setSaveError(
        error instanceof Error
          ? error.message
          : "Something went wrong. Please try again."
      );
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function goNext() {
    if (step === 1 && !validateStep1()) return;
    if (step === 2 && !validateStep2()) return;

    const saved = await saveStep(step);
    if (!saved) return;

    // No persona selected: skip step 2 completely.
    if (step === 1 && !hasBackgroundStep) {
      moveTo(3);
      return;
    }

    moveTo(Math.min(3, step + 1));
  }

  function goBack() {
    setErrors({});
    setSaveError(null);

    // Coming back from step 3 with no persona: skip step 2 too.
    if (step === 3 && !hasBackgroundStep) {
      moveTo(1);
      return;
    }
    moveTo(Math.max(1, step - 1));
  }

  // Skip: save the current step first, then go to /home.
  async function skipSetup() {
    const saved = await saveStep(step);
    if (!saved || previewMode.current) return;
    router.push("/home");
  }

  async function finishSetup() {
    if (!validateStep3()) return;

    const saved = await saveStep(3);
    if (!saved || previewMode.current) return;
    router.push("/home");
  }

  const stepTitles = ["About you", "Background", "Show your work"];
  const stepDescriptions = [
    "Tell us who you are and what you want to connect about.",
    "Add your education or experience.",
    "Share your skills, languages and professional links.",
  ];

  // What the live preview counts towards "profile strength".
  const checklist = [
    { label: "Username", done: username.trim() !== "" },
    { label: "Location", done: location.trim() !== "" },
    { label: "A short intro", done: about.trim() !== "" },
    { label: "Your personas", done: selectedPersonas.length > 0 },
    {
      label: "Education or work",
      done: institution.trim() !== "" || organisation.trim() !== "",
    },
    { label: "Skills", done: skills.length > 0 },
    {
      label: "Languages",
      done: languages.some((language) => language.name.trim() !== ""),
    },
    {
      label: "A professional link",
      done: linkedin.trim() !== "" || portfolio.trim() !== "",
    },
  ];

  return (
    <main
      className={`ps-root relative flex h-dvh w-full flex-col overflow-hidden ${MESH_BG} px-4 py-3 sm:px-6`}
    >
      <MeshOrbs />
      <style>{SLIDE_CSS}</style>

      {/* Top bar: brand, and where you are in the three steps. */}
      <div className="relative flex shrink-0 items-center justify-between gap-4">
        <Link
          href="/"
          aria-label="I2Hub home"
          className="flex items-center gap-3 rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange"
        >
          <LogoMark />
          <span className="hidden font-heading text-lg font-bold tracking-tight text-brand-navy sm:inline">
            Indian Innovators Hub
          </span>
        </Link>

        <ol
          aria-label="Profile setup steps"
          className="flex items-center gap-1 rounded-full bg-white/80 p-1 shadow-sm ring-1 ring-slate-900/5 backdrop-blur"
        >
          {stepTitles.map((title, index) => {
            const number = index + 1;
            const current = number === step;
            const finished = number < step;
            const skipped = number === 2 && !hasBackgroundStep;
            return (
              <li
                key={title}
                aria-current={current ? "step" : undefined}
                className={`flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-semibold transition-all duration-200 ${
                  current
                    ? "bg-brand-navy text-white shadow-md shadow-brand-navy/30"
                    : finished
                      ? "text-brand-navy"
                      : "text-slate-500"
                } ${skipped ? "opacity-50" : ""}`}
              >
                <span
                  aria-hidden="true"
                  className={`flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-bold transition-colors duration-200 ${
                    current
                      ? "bg-white/20 text-white"
                      : finished
                        ? "bg-emerald-500 text-white"
                        : "bg-slate-100 text-slate-500 ring-1 ring-slate-200"
                  }`}
                >
                  {finished ? (
                    <svg viewBox="0 0 20 20" className="h-3 w-3" fill="currentColor">
                      <path d="M8.2 13.4 4.8 10l1.2-1.2 2.2 2.2 5.8-5.8L15.2 6.4l-7 7z" />
                    </svg>
                  ) : (
                    number
                  )}
                </span>
                <span className="hidden md:inline">{title}</span>
              </li>
            );
          })}
        </ol>
      </div>

      <div className="relative mt-3 grid min-h-0 flex-1 gap-5 lg:grid-cols-[320px_minmax(0,1fr)] xl:grid-cols-[360px_minmax(0,1fr)]">
        <ProfilePreview
          initials={initials}
          photoUrl={avatarUrl || null}
          username={username.trim()}
          location={location.trim()}
          about={about.trim()}
          personas={selectedPersonas}
          skills={skills}
          checklist={checklist}
        />

        <section className="mx-auto flex min-h-0 w-full max-w-3xl flex-col rounded-3xl bg-gradient-to-b from-white via-white to-brand-mist p-5 shadow-[0_30px_70px_-25px_rgba(16,42,99,0.45)] ring-1 ring-slate-900/5 sm:p-6 lg:max-w-none">
      {/* Header */}
      <header className="mb-4 flex shrink-0 items-center gap-4">
        {/* A small ring: how far through the three steps you are. */}
        <svg
          viewBox="0 0 56 56"
          className="h-14 w-14 shrink-0"
          role="img"
          aria-label={`Step ${step} of 3`}
        >
          <circle cx="28" cy="28" r="23" fill="none" stroke="#e3ebf8" strokeWidth="5" />
          <circle
            cx="28"
            cy="28"
            r="23"
            fill="none"
            stroke="url(#hd-grad)"
            strokeWidth="5"
            strokeLinecap="round"
            strokeDasharray={2 * Math.PI * 23}
            strokeDashoffset={2 * Math.PI * 23 * (1 - step / 3)}
            transform="rotate(-90 28 28)"
            style={{ transition: "stroke-dashoffset 0.5s ease" }}
          />
          <text x="28" y="33" textAnchor="middle" className="fill-brand-navy text-[15px] font-extrabold">
            {step}/3
          </text>
          <defs>
            <linearGradient id="hd-grad" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#0b52bd" />
              <stop offset="1" stopColor="#ff9933" />
            </linearGradient>
          </defs>
        </svg>

        <div className="min-w-0">
          <h1 className="font-heading text-2xl font-extrabold tracking-tight text-slate-900">
            {stepTitles[step - 1]}
          </h1>
          <p className="text-sm text-slate-500">
            {stepDescriptions[step - 1]}{" "}
            <span className="font-medium text-emerald-700">Everything here is optional.</span>
          </p>
        </div>
      </header>

      {/* Only this area scrolls, and only when a step is taller than the screen. */}
      <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden pr-1 [scrollbar-width:thin]">
        <div key={step} className={direction === "fwd" ? "ps-fwd" : "ps-back"}>
        {/* STEP 1 */}
        {step === 1 && (
          <div className="space-y-4">
            <div className="flex items-center gap-4 rounded-2xl border border-slate-100 bg-slate-50/60 p-3">
              <span
                role="img"
                aria-label="Your profile picture"
                className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-brand-navy to-[#0b52bd] text-lg font-bold text-white shadow-md shadow-brand-navy/30 ring-4 ring-white"
              >
                {avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={avatarUrl} alt="" className="h-full w-full object-cover" />
                ) : (
                  initials
                )}
              </span>

              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-slate-800">Profile photo</p>
                <p className="text-xs text-slate-500">
                  JPG, PNG or WebP. We crop it to a square for you.
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => avatarInput.current?.click()}
                    disabled={avatarBusy}
                    className="rounded-lg bg-brand-navy px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-brand-ink focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-orange/50 disabled:opacity-60"
                  >
                    {avatarBusy ? "Preparing…" : avatarUrl ? "Change photo" : "Upload photo"}
                  </button>
                  {avatarUrl && !avatarBusy ? (
                    <button
                      type="button"
                      onClick={removeAvatar}
                      className="rounded-lg px-3 py-1.5 text-xs font-semibold text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange"
                    >
                      Remove
                    </button>
                  ) : null}
                </div>
                {avatarError ? (
                  <p role="alert" className="mt-1.5 text-xs font-medium text-rose-600">
                    {avatarError}
                  </p>
                ) : null}
              </div>

              <input
                ref={avatarInput}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                tabIndex={-1}
                aria-label="Upload a profile photo"
                onChange={(event) => chooseAvatar(event.target.files?.[0])}
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="username" className={labelClass}>
                Username
              </label>
              <div className="relative">
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold text-slate-500"
                >
                  @
                </span>
              <input
                id="username"
                value={username}
                onChange={(e) => {
                  setUsername(e.target.value.toLowerCase());
                  clearError("username");
                }}
                maxLength={30}
                autoComplete="off"
                placeholder="choose.a.username"
                aria-invalid={!!errors.username}
                aria-describedby="username-help"
                className={`${inputClass(errors.username)} pl-8`}
              />
              </div>

              <p aria-live="polite" className="mt-1 text-xs">
                {usernameStatus === "checking" && (
                  <span className="text-slate-500">Checking availability…</span>
                )}
                {usernameStatus === "available" && (
                  <span className="text-emerald-600">✓ Username is available</span>
                )}
                {usernameStatus === "taken" && (
                  <span className="text-rose-600">✗ Username is already taken</span>
                )}
              </p>

              {errors.username ? (
                <FieldError message={errors.username} />
              ) : (
                <p id="username-help" className="mt-1 text-xs text-slate-500">
                  3–30 characters: a-z, 0-9, dot or underscore. Changeable
                  once every 30 days.
                </p>
              )}
            </div>

            <div>
              <label htmlFor="location" className={labelClass}>
                Location
              </label>
              <div className="relative">
                <svg
                  viewBox="0 0 24 24"
                  className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500"
                  fill="currentColor"
                  aria-hidden="true"
                >
                  <path d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z" />
                </svg>
                <input
                  id="location"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="City, State"
                  className={`${inputClass()} pl-10`}
                />
              </div>
            </div>

            </div>

            <div>
              <label htmlFor="about" className={labelClass}>
                About me
              </label>
              <textarea
                id="about"
                value={about}
                onChange={(e) => setAbout(e.target.value)}
                maxLength={3000}
                rows={2}
                placeholder="Write a short introduction: who you are, what you work on, and what you want to connect about."
                className={`${inputClass()} h-auto min-h-[5.5rem] resize-none py-2.5`}
              />
              <p className="mt-1 text-right text-xs text-slate-500">
                {wordCount} {wordCount === 1 ? "word" : "words"} ·{" "}
                {about.length}/3000 characters
              </p>
            </div>

            <fieldset>
              <legend className={labelClass}>Personas</legend>
              <p className="mb-2 text-sm text-slate-500">
                Select one or more that describe you. This decides which
                questions you see next.
              </p>

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                {personas.map((persona) => {
                  const selected = selectedPersonas.includes(persona);
                  return (
                    <label
                      key={persona}
                      className={`relative flex cursor-pointer flex-col items-center gap-1.5 rounded-2xl border-2 px-2 py-3 text-center text-xs font-semibold transition focus-within:ring-4 focus-within:ring-brand-orange/40 ${
                        selected
                          ? "border-brand-navy bg-brand-mist text-brand-navy"
                          : "border-slate-200 text-slate-600 hover:border-slate-300 hover:bg-slate-50"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={selected}
                        onChange={() => togglePersona(persona)}
                        className="sr-only"
                      />
                      <svg
                        viewBox="0 0 24 24"
                        className={`h-6 w-6 ${selected ? "text-brand-navy" : "text-slate-500"}`}
                        fill="currentColor"
                        aria-hidden="true"
                      >
                        <path d={personaIcons[persona]} />
                      </svg>
                      {persona}
                      {selected && (
                        <span
                          aria-hidden="true"
                          className="absolute right-1.5 top-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-brand-navy text-white"
                        >
                          <svg viewBox="0 0 20 20" className="h-3 w-3" fill="currentColor">
                            <path d="M8.2 13.4 4.8 10l1.2-1.2 2.2 2.2 5.8-5.8L15.2 6.4l-7 7z" />
                          </svg>
                        </span>
                      )}
                    </label>
                  );
                })}
              </div>
            </fieldset>
          </div>
        )}

        {/* STEP 2 */}
        {step === 2 && (
          <div className="space-y-5">
            <p className="rounded-xl bg-brand-mist px-4 py-3 text-sm font-medium text-brand-navy">
              Based on your selection: {selectedPersonas.join(", ")}
            </p>

            {showEducation && (
              <section className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
                <h2 className="font-heading text-base font-bold text-slate-900 sm:col-span-2">
                  Education
                </h2>

                <div className="sm:col-span-2">
                  <label htmlFor="institution" className={labelClass}>
                    Institution
                  </label>
                  <input
                    id="institution"
                    value={institution}
                    onChange={(e) => {
                      setInstitution(e.target.value);
                      clearError("institution");
                    }}
                    placeholder={educationText.institutionPlaceholder}
                    aria-invalid={!!errors.institution}
                    className={inputClass(errors.institution)}
                  />
                  <FieldError message={errors.institution} />
                </div>

                <div>
                  <label htmlFor="level" className={labelClass}>
                    Education level
                  </label>
                  <select
                    id="level"
                    value={level}
                    onChange={(e) => {
                      setLevel(e.target.value);
                      clearError("level");
                    }}
                    aria-invalid={!!errors.level}
                    className={inputClass(errors.level)}
                  >
                    <option value="">Select level</option>
                    {educationLevels.map((item) => (
                      <option key={item} value={item}>
                        {item}
                      </option>
                    ))}
                  </select>
                  <FieldError message={errors.level} />
                </div>

                <div>
                  <label htmlFor="degree" className={labelClass}>
                    Degree or field
                  </label>
                  <input
                    id="degree"
                    value={degree}
                    onChange={(e) => setDegree(e.target.value)}
                    placeholder={educationText.degreePlaceholder}
                    className={inputClass()}
                  />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="educationStart" className={labelClass}>
                      Start year
                    </label>
                    <input
                      id="educationStart"
                      type="number"
                      min={1950}
                      max={2100}
                      value={educationStart}
                      onChange={(e) => {
                        setEducationStart(e.target.value);
                        clearError("educationEnd");
                      }}
                      placeholder="YYYY"
                      className={inputClass()}
                    />
                  </div>
                  <div>
                    <label htmlFor="educationEnd" className={labelClass}>
                      End year
                    </label>
                    <input
                      id="educationEnd"
                      type="number"
                      min={1950}
                      max={2100}
                      value={educationEnd}
                      onChange={(e) => {
                        setEducationEnd(e.target.value);
                        clearError("educationEnd");
                      }}
                      placeholder="YYYY"
                      aria-invalid={!!errors.educationEnd}
                      className={inputClass(errors.educationEnd)}
                    />
                    <FieldError message={errors.educationEnd} />
                  </div>
                </div>

                <div>
                  <label htmlFor="grade" className={labelClass}>
                    Grade or marks{" "}
                    <span className="font-normal text-slate-500">
                      (optional)
                    </span>
                  </label>
                  <input
                    id="grade"
                    value={grade}
                    onChange={(e) => setGrade(e.target.value)}
                    placeholder="CGPA or percentage"
                    className={inputClass()}
                  />
                </div>
              </section>
            )}

            {showExperience && (
              <section className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
                <h2 className="font-heading text-base font-bold text-slate-900 sm:col-span-2">
                  {experienceHeading}
                </h2>

                <div>
                  <label htmlFor="organisation" className={labelClass}>
                    {experienceText.orgLabel}
                  </label>
                  <input
                    id="organisation"
                    value={organisation}
                    onChange={(e) => {
                      setOrganisation(e.target.value);
                      clearError("organisation");
                    }}
                    placeholder={experienceText.orgPlaceholder}
                    aria-invalid={!!errors.organisation}
                    className={inputClass(errors.organisation)}
                  />
                  <FieldError message={errors.organisation} />
                </div>

                <div>
                  <label htmlFor="jobTitle" className={labelClass}>
                    {experienceText.titleLabel}
                  </label>
                  <input
                    id="jobTitle"
                    value={jobTitle}
                    onChange={(e) => {
                      setJobTitle(e.target.value);
                      clearError("jobTitle");
                    }}
                    placeholder={experienceText.titlePlaceholder}
                    aria-invalid={!!errors.jobTitle}
                    className={inputClass(errors.jobTitle)}
                  />
                  <FieldError message={errors.jobTitle} />
                </div>

                <div className="grid grid-cols-2 gap-4 sm:col-span-2">
                  <div>
                    <label htmlFor="experienceStart" className={labelClass}>
                      Start year
                    </label>
                    <input
                      id="experienceStart"
                      type="number"
                      min={1950}
                      max={2100}
                      value={experienceStart}
                      onChange={(e) => {
                        setExperienceStart(e.target.value);
                        clearError("experienceEnd");
                      }}
                      placeholder="YYYY"
                      className={inputClass()}
                    />
                  </div>
                  <div>
                    <label htmlFor="experienceEnd" className={labelClass}>
                      End year
                    </label>
                    <input
                      id="experienceEnd"
                      value={experienceEnd}
                      onChange={(e) => {
                        setExperienceEnd(e.target.value);
                        clearError("experienceEnd");
                      }}
                      placeholder="YYYY or now"
                      aria-invalid={!!errors.experienceEnd}
                      className={inputClass(errors.experienceEnd)}
                    />
                    <FieldError message={errors.experienceEnd} />
                  </div>
                </div>
              </section>
            )}
          </div>
        )}

        {/* STEP 3 */}
        {step === 3 && (
          <div className="space-y-5">
            <section className="rounded-2xl border border-slate-100 bg-slate-50/60 p-4">
              <label htmlFor="skillInput" className={labelClass}>
                {skillsLabel}
              </label>

              <div className="flex gap-2">
                <input
                  id="skillInput"
                  value={skillInput}
                  onChange={(e) => {
                    setSkillInput(e.target.value);
                    clearError("skills");
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addSkill();
                    }
                  }}
                  placeholder={skillPlaceholder}
                  aria-invalid={!!errors.skills}
                  className={inputClass(errors.skills)}
                />
                <button
                  type="button"
                  onClick={addSkill}
                  disabled={skills.length >= 30}
                  className="rounded-xl bg-brand-navy px-5 text-sm font-semibold text-white transition hover:bg-brand-ink disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Add
                </button>
              </div>

              {errors.skills ? (
                <FieldError message={errors.skills} />
              ) : (
                <p className="mt-1 text-xs text-slate-500">
                  Press Enter or click Add. Up to 30 ({skills.length}/30).
                </p>
              )}

              {skills.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {skills.map((skill) => (
                    <span
                      key={skill}
                      className="flex items-center gap-2 rounded-full bg-brand-mist px-3 py-1.5 text-sm font-medium text-brand-navy"
                    >
                      {skill}
                      <button
                        type="button"
                        onClick={() =>
                          setSkills((current) =>
                            current.filter((item) => item !== skill)
                          )
                        }
                        aria-label={`Remove ${skill}`}
                        className="text-brand-navy/70 hover:text-brand-navy"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}

              <div className="mt-3">
                <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Popular
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {skillSuggestions
                    .filter((name) => !skills.some((skill) => skill.toLowerCase() === name.toLowerCase()))
                    .slice(0, 6)
                    .map((name) => (
                      <button
                        key={name}
                        type="button"
                        onClick={() => addSuggestedSkill(name)}
                        className="rounded-full border border-dashed border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-600 transition hover:border-brand-navy hover:bg-brand-mist hover:text-brand-navy focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange"
                      >
                        + {name}
                      </button>
                    ))}
                </div>
              </div>
            </section>

            <section className="rounded-2xl border border-slate-100 bg-slate-50/60 p-4">
              <div className="mb-3 flex items-center justify-between">
                <p className="text-sm font-medium text-slate-700">Languages</p>
                <button
                  type="button"
                  disabled={languages.length >= 15}
                  onClick={() =>
                    setLanguages((current) => [
                      ...current,
                      { name: "", level: "Conversational" },
                    ])
                  }
                  className="text-sm font-semibold text-orange-700 hover:text-orange-800 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  + Add language
                </button>
              </div>

              <div className="space-y-3">
                {languages.map((language, index) => (
                  <div
                    key={index}
                    className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_1fr_auto]"
                  >
                    <input
                      aria-label={`Language ${index + 1}`}
                      value={language.name}
                      onChange={(e) =>
                        updateLanguage(index, "name", e.target.value)
                      }
                      placeholder="Language name"
                      className={inputClass()}
                    />

                    <select
                      aria-label={`Language level ${index + 1}`}
                      value={language.level}
                      onChange={(e) =>
                        updateLanguage(index, "level", e.target.value)
                      }
                      className={inputClass()}
                    >
                      {languageLevels.map((item) => (
                        <option key={item}>{item}</option>
                      ))}
                    </select>

                    <button
                      type="button"
                      onClick={() => removeLanguage(index)}
                      aria-label={`Remove language ${index + 1}`}
                      className="rounded-xl px-3 text-sm text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {languageSuggestions
                  .filter((name) => !languages.some((language) => language.name.toLowerCase() === name.toLowerCase()))
                  .slice(0, 6)
                  .map((name) => (
                    <button
                      key={name}
                      type="button"
                      onClick={() => addSuggestedLanguage(name)}
                      className="rounded-full border border-dashed border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-600 transition hover:border-brand-navy hover:bg-brand-mist hover:text-brand-navy focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange"
                    >
                      + {name}
                    </button>
                  ))}
              </div>
              <p className="mt-2 text-xs text-slate-500">
                Add up to 15 languages ({languages.length}/15).
              </p>
            </section>

            <section className="space-y-3 rounded-2xl border border-slate-100 bg-slate-50/60 p-4">
              <div>
                <label htmlFor="linkedin" className={labelClass}>
                  LinkedIn{" "}
                  <span className="font-normal text-slate-500">(optional)</span>
                </label>
                <input
                  id="linkedin"
                  type="url"
                  value={linkedin}
                  onChange={(e) => {
                    setLinkedin(e.target.value);
                    clearError("linkedin");
                  }}
                  placeholder="https://linkedin.com/in/your-profile"
                  aria-invalid={!!errors.linkedin}
                  className={inputClass(errors.linkedin)}
                />
                <FieldError message={errors.linkedin} />
              </div>

              <div>
                <label htmlFor="portfolio" className={labelClass}>
                  GitHub or portfolio link{" "}
                  <span className="font-normal text-slate-500">(optional)</span>
                </label>
                <input
                  id="portfolio"
                  type="url"
                  value={portfolio}
                  onChange={(e) => {
                    setPortfolio(e.target.value);
                    clearError("portfolio");
                  }}
                  placeholder="https://github.com/your-name or https://your-portfolio.com"
                  aria-invalid={!!errors.portfolio}
                  className={inputClass(errors.portfolio)}
                />
                <FieldError message={errors.portfolio} />
              </div>
            </section>

            <fieldset>
              <legend className={labelClass}>Profile visibility</legend>
              <div className="grid gap-2 sm:grid-cols-3">
                {visibilityOptions.map((option) => (
                  <label
                    key={option.value}
                    className={`flex cursor-pointer items-start gap-2.5 rounded-xl border-2 p-3 text-sm transition focus-within:ring-4 focus-within:ring-brand-orange/40 ${
                      visibility === option.value
                        ? "border-brand-navy bg-brand-mist"
                        : "border-slate-200 hover:bg-slate-50"
                    }`}
                  >
                    <input
                      type="radio"
                      name="visibility"
                      value={option.value}
                      checked={visibility === option.value}
                      onChange={(e) => setVisibility(e.target.value)}
                      className="mt-0.5 accent-brand-navy"
                    />
                    <span>
                      <span className="block font-semibold text-slate-900">
                        {option.value}
                      </span>
                      <span className="block text-xs text-slate-500">
                        {option.hint}
                      </span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
          </div>
        )}

        </div>

        {/* Server error (for example username taken, or 30-day limit) */}
        {saveError && (
          <p
            role="alert"
            className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700"
          >
            {saveError}
          </p>
        )}
      </div>

      {/* Footer buttons: always visible, outside the scrolling area */}
      <div className="mt-4 flex shrink-0 items-center justify-between gap-3 border-t border-slate-100 pt-4">
        <button
          type="button"
          onClick={skipSetup}
          disabled={saving}
          className="rounded-lg px-3 py-2 text-sm font-semibold text-slate-600 transition-colors duration-200 hover:bg-slate-100 hover:text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange disabled:opacity-50"
        >
          Skip for now
        </button>

        <div className="flex gap-3">
          {step > 1 && (
            <button
              type="button"
              onClick={goBack}
              disabled={saving}
              className="h-11 rounded-xl border border-slate-300 bg-white px-5 text-sm font-semibold text-slate-700 transition duration-200 hover:bg-slate-50 disabled:opacity-50"
            >
              Back
            </button>
          )}

          {step < 3 ? (
            <button
              type="button"
              onClick={goNext}
              disabled={saving}
              className="flex h-11 items-center gap-2 rounded-xl bg-brand-navy px-6 text-sm font-semibold text-white shadow-md shadow-brand-navy/25 transition duration-200 hover:bg-brand-ink focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-orange/40 disabled:opacity-60"
            >
              {saving ? "Saving..." : "Continue"}
              {!saving && (
                <svg viewBox="0 0 20 20" className="h-4 w-4" fill="currentColor" aria-hidden="true">
                  <path fillRule="evenodd" clipRule="evenodd" d="M7.2 4.2a1 1 0 0 1 1.4 0l5.1 5.1a1 1 0 0 1 0 1.4l-5.1 5.1a1 1 0 0 1-1.4-1.4L11.6 10 7.2 5.6a1 1 0 0 1 0-1.4z" />
                </svg>
              )}
            </button>
          ) : (
            <button
              type="button"
              onClick={finishSetup}
              disabled={saving}
              className="flex h-11 items-center gap-2 rounded-xl bg-brand-navy px-6 text-sm font-semibold text-white shadow-md shadow-brand-navy/25 transition duration-200 hover:bg-brand-ink focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-orange/40 disabled:opacity-60"
            >
              {saving ? "Saving..." : "Finish"}
            </button>
          )}
        </div>
      </div>
        </section>
      </div>
    </main>
  );
}
