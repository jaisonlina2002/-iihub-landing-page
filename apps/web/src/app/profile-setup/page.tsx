"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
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

type UsernameStatus = "idle" | "checking" | "available" | "taken";

const baseInput =
  "w-full rounded-lg border bg-white px-4 py-3 text-sm text-gray-900 outline-none transition placeholder:text-gray-500 focus:ring-2";

function inputClass(error?: string) {
  return `${baseInput} ${
    error
      ? "border-red-500 focus:border-red-500 focus:ring-red-100"
      : "border-gray-300 focus:border-blue-600 focus:ring-blue-100"
  }`;
}

const labelClass = "mb-2 block text-sm font-medium text-gray-800";

function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p role="alert" className="mt-1 text-xs text-red-600">
      {message}
    </p>
  );
}

export default function ProfileSetupPage() {
  const router = useRouter();

  const [step, setStep] = useState(1);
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
  const [selectedPersonas, setSelectedPersonas] = useState<string[]>([]);

  // TODO: fill this from the Google sign-in response when available.
  const googlePhotoUrl: string | null = null;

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
      setStep(3);
      return;
    }

    setStep((current) => Math.min(3, current + 1));
  }

  function goBack() {
    setErrors({});
    setSaveError(null);

    // Coming back from step 3 with no persona: skip step 2 too.
    if (step === 3 && !hasBackgroundStep) {
      setStep(1);
      return;
    }
    setStep((current) => Math.max(1, current - 1));
  }

  // Skip: save the current step first, then go to /home.
  async function skipSetup() {
    const saved = await saveStep(step);
    if (!saved) return;
    router.push("/home");
  }

  async function finishSetup() {
    if (!validateStep3()) return;

    const saved = await saveStep(3);
    if (!saved) return;
    router.push("/home");
  }

  const stepTitles = ["About you", "Background", "Show your work"];
  const stepDescriptions = [
    "Tell us who you are and what you want to connect about.",
    "Add your education or experience.",
    "Share your skills, languages and professional links.",
  ];

  return (
    <main className="min-h-screen bg-gray-50 px-4 py-10">
      <section className="mx-auto max-w-2xl rounded-2xl border border-gray-100 bg-white p-6 shadow-sm sm:p-8">
        {/* Header */}
        <header className="mb-8">
          <p className="text-xs font-semibold uppercase tracking-wide text-blue-600">
            Profile setup · Step {step} of 3
          </p>

          <div
            className="mt-4 flex gap-2"
            role="progressbar"
            aria-label="Setup progress"
            aria-valuenow={step}
            aria-valuemin={1}
            aria-valuemax={3}
          >
            {[1, 2, 3].map((number) => (
              <div
                key={number}
                className={`h-1.5 flex-1 rounded-full transition-colors ${
                  number <= step ? "bg-blue-600" : "bg-gray-200"
                }`}
              />
            ))}
          </div>

          <h1 className="mt-6 text-2xl font-bold text-gray-900">
            {stepTitles[step - 1]}
          </h1>
          <p className="mt-2 text-sm text-gray-600">
            {stepDescriptions[step - 1]}
          </p>
          <p className="mt-1 text-xs text-gray-500">
            Every field is optional. You can skip any step and finish later.
          </p>
        </header>

        {/* STEP 1 */}
        {step === 1 && (
          <div className="space-y-6">
            {/* Avatar: Google photo or initials (no upload yet) */}
            <div
              role="img"
              aria-label="Profile picture"
              className="mx-auto flex h-20 w-20 items-center justify-center overflow-hidden rounded-full bg-blue-100 text-2xl font-bold text-blue-700"
            >
              {googlePhotoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={googlePhotoUrl}
                  alt="Your Google profile picture"
                  className="h-full w-full object-cover"
                />
              ) : (
                initials
              )}
            </div>

            <div>
              <label htmlFor="username" className={labelClass}>
                Username
              </label>
              <input
                id="username"
                value={username}
                onChange={(e) => {
                  setUsername(e.target.value.toLowerCase());
                  clearError("username");
                }}
                maxLength={30}
                autoComplete="off"
                placeholder="Choose a unique username"
                aria-invalid={!!errors.username}
                aria-describedby="username-help"
                className={inputClass(errors.username)}
              />

              <p aria-live="polite" className="mt-1 text-xs">
                {usernameStatus === "checking" && (
                  <span className="text-gray-500">Checking availability…</span>
                )}
                {usernameStatus === "available" && (
                  <span className="text-green-600">✓ Username is available</span>
                )}
                {usernameStatus === "taken" && (
                  <span className="text-red-600">✗ Username is already taken</span>
                )}
              </p>

              {errors.username ? (
                <FieldError message={errors.username} />
              ) : (
                <p id="username-help" className="mt-1 text-xs text-gray-500">
                  3–30 characters. Start with a letter. Use only a-z, 0-9, dot
                  (.) and underscore (_). You can change your username only
                  once every 30 days.
                </p>
              )}
            </div>

            <div>
              <label htmlFor="location" className={labelClass}>
                Location
              </label>
              <input
                id="location"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="City, State"
                className={inputClass()}
              />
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
                rows={5}
                placeholder="Write a short introduction: who you are, what you work on, and what you want to connect about."
                className={inputClass()}
              />
              <p className="mt-1 text-right text-xs text-gray-500">
                {wordCount} {wordCount === 1 ? "word" : "words"} ·{" "}
                {about.length}/3000 characters
              </p>
            </div>

            <fieldset>
              <legend className={labelClass}>Personas</legend>
              <p className="mb-3 text-sm text-gray-600">
                Select one or more that describe you. This decides which
                questions you see next.
              </p>

              <div className="flex flex-wrap gap-3">
                {personas.map((persona) => {
                  const selected = selectedPersonas.includes(persona);
                  return (
                    <label
                      key={persona}
                      className={`flex cursor-pointer items-center gap-2 rounded-lg border px-4 py-2.5 text-sm font-medium transition ${
                        selected
                          ? "border-blue-600 bg-blue-50 text-blue-800"
                          : "border-gray-200 text-gray-700 hover:border-gray-300 hover:bg-gray-50"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={selected}
                        onChange={() => togglePersona(persona)}
                        className="accent-blue-600"
                      />
                      {persona}
                    </label>
                  );
                })}
              </div>
            </fieldset>
          </div>
        )}

        {/* STEP 2 */}
        {step === 2 && (
          <div className="space-y-8">
            <p className="rounded-lg bg-blue-50 px-4 py-3 text-sm text-blue-800">
              Based on your selection: {selectedPersonas.join(", ")}
            </p>

            {showEducation && (
              <section className="space-y-4">
                <h2 className="text-base font-semibold text-gray-900">
                  Education
                </h2>

                <div>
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
                    <span className="font-normal text-gray-500">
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
              <section className="space-y-4">
                <h2 className="text-base font-semibold text-gray-900">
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

                <div className="grid grid-cols-2 gap-4">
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
          <div className="space-y-8">
            <section>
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
                  className="rounded-lg bg-blue-600 px-5 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Add
                </button>
              </div>

              {errors.skills ? (
                <FieldError message={errors.skills} />
              ) : (
                <p className="mt-1 text-xs text-gray-500">
                  Press Enter or click Add. Up to 30 ({skills.length}/30).
                </p>
              )}

              {skills.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {skills.map((skill) => (
                    <span
                      key={skill}
                      className="flex items-center gap-2 rounded-full bg-blue-50 px-3 py-1.5 text-sm text-blue-800"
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
                        className="text-blue-600 hover:text-blue-900"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </section>

            <section>
              <div className="mb-3 flex items-center justify-between">
                <p className="text-sm font-medium text-gray-800">Languages</p>
                <button
                  type="button"
                  disabled={languages.length >= 15}
                  onClick={() =>
                    setLanguages((current) => [
                      ...current,
                      { name: "", level: "Conversational" },
                    ])
                  }
                  className="text-sm font-medium text-blue-600 hover:text-blue-800 disabled:cursor-not-allowed disabled:opacity-50"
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
                      className="rounded-lg px-3 text-sm text-gray-500 hover:bg-gray-100 hover:text-gray-800"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
              <p className="mt-2 text-xs text-gray-500">
                Add up to 15 languages ({languages.length}/15).
              </p>
            </section>

            <section className="space-y-4">
              <div>
                <label htmlFor="linkedin" className={labelClass}>
                  LinkedIn{" "}
                  <span className="font-normal text-gray-500">(optional)</span>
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
                  <span className="font-normal text-gray-500">(optional)</span>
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
              <div className="space-y-3">
                {visibilityOptions.map((option) => (
                  <label
                    key={option.value}
                    className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm transition ${
                      visibility === option.value
                        ? "border-blue-600 bg-blue-50"
                        : "border-gray-200 hover:bg-gray-50"
                    }`}
                  >
                    <input
                      type="radio"
                      name="visibility"
                      value={option.value}
                      checked={visibility === option.value}
                      onChange={(e) => setVisibility(e.target.value)}
                      className="mt-0.5 accent-blue-600"
                    />
                    <span>
                      <span className="block font-medium text-gray-900">
                        {option.value}
                      </span>
                      <span className="block text-xs text-gray-600">
                        {option.hint}
                      </span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
          </div>
        )}

        {/* Server error (for example username taken, or 30-day limit) */}
        {saveError && (
          <p
            role="alert"
            className="mt-6 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            {saveError}
          </p>
        )}

        {/* Footer buttons (stay visible on long pages) */}
        <div className="sticky bottom-0 -mx-6 mt-8 -mb-6 flex items-center justify-between gap-3 rounded-b-2xl border-t border-gray-100 bg-white px-6 py-4 sm:-mx-8 sm:-mb-8 sm:px-8">
          <button
            type="button"
            onClick={skipSetup}
            disabled={saving}
            className="text-sm font-medium text-gray-600 underline-offset-4 hover:text-gray-900 hover:underline disabled:opacity-50"
          >
            Skip for now
          </button>

          <div className="flex gap-3">
            {step > 1 && (
              <button
                type="button"
                onClick={goBack}
                disabled={saving}
                className="rounded-lg border border-gray-300 px-5 py-2.5 text-sm font-semibold text-gray-700 transition hover:bg-gray-50 disabled:opacity-50"
              >
                Back
              </button>
            )}

            {step < 3 ? (
              <button
                type="button"
                onClick={goNext}
                disabled={saving}
                className="rounded-lg bg-blue-600 px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:opacity-60"
              >
                {saving ? "Saving..." : "Next"}
              </button>
            ) : (
              <button
                type="button"
                onClick={finishSetup}
                disabled={saving}
                className="rounded-lg bg-blue-600 px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:opacity-60"
              >
                {saving ? "Saving..." : "Finish"}
              </button>
            )}
          </div>
        </div>
      </section>
    </main>
  );
}