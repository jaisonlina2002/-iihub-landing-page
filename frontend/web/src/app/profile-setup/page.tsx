"use client";

import { dateOfBirthProblem } from "@/shared/utils/age";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { LogoMark } from "@/features/identity/components/LoginView";
import { MESH_BG, MeshOrbs } from "@/features/identity/components/MeshBackground";
import { fitAvatar } from "@/features/media/avatar";
import {
  emptyEducation,
  emptyExperience,
  savableEducation,
  savableExperience,
  previewEducation,
  previewExperience,
  validateEducation,
  validateExperience,
} from "@/features/profile/entries";
import { describeApplied } from "@/features/profile/resume";
import {
  checkUsername,
  getProfileSetup,
  uploadResume,
  getStoredResume,
  deleteStoredResume,
  type StoredResume,
  saveProfileStep,
} from "@/features/profile/api/profileSetup";
import { isValidUrl, usernameRegex } from "@shared/validation/profileSetup";
import { fromSetup } from "./fromSetup";
import { announceProfileUpdated } from "@/features/profile/components/profileEvents";
import ProfilePreview from "./ProfilePreview";
import StepAbout, { type UsernameStatus } from "./StepAbout";
import ResumeReview from "./ResumeReview";
import StepBackground from "./StepBackground";
import StepSkills from "./StepSkills";
import type { ResumeOutcome } from "./ResumeUpload";
import type { FormErrors, ProfileForm } from "./constants";
import BrandName from '@/features/identity/components/BrandName';
import { SetupSkeleton } from '@/shared/layout/PageSkeletons';
import { displayMessage } from '@shared/api/user-message';

const SLIDE_CSS = `
@keyframes ps-in-fwd { from { opacity: 0; transform: translateX(28px); } to { opacity: 1; transform: none; } }
@keyframes ps-in-back { from { opacity: 0; transform: translateX(-28px); } to { opacity: 1; transform: none; } }
.ps-fwd { animation: ps-in-fwd 0.3s ease-out both; }
.ps-back { animation: ps-in-back 0.3s ease-out both; }
.ps-root button:not(:disabled), .ps-root label { cursor: pointer; }
@media (prefers-reduced-motion: reduce) { .ps-fwd, .ps-back { animation: none; } }
`;

/** Where this browser last left off, so coming back resumes on that step. */
const STEP_KEY = "i2hub.profileSetup.step";

function rememberStep(step: number | null) {
  try {
    if (step === null) window.localStorage.removeItem(STEP_KEY);
    else window.localStorage.setItem(STEP_KEY, String(step));
  } catch {
    // Storage blocked: the saved answers still load, from step 1.
  }
}

const STEP_TITLES = ["About you", "Background", "Show your work"];
const STEP_DESCRIPTIONS = [
  "Tell us who you are and what you want to connect about.",
  "Add your education and work experience.",
  "Share your skills, languages and professional links.",
];

const EMPTY_FORM: ProfileForm = {
  username: "",
  location: "",
  dateOfBirth: "",
  about: "",
  avatarUrl: "",
  personas: [],
  education: [emptyEducation()],
  experience: [emptyExperience()],
  skills: [],
  languages: [{ name: "", level: "Conversational" }],
  certifications: [],
  linkedin: "",
  portfolio: "",
};

/** Sample answers for the development design preview (?preview=1&sample=1). */
const SAMPLE_FORM: Partial<ProfileForm> = {
  username: "priya.nair",
  location: "Chennai, Tamil Nadu",
  about:
    "Robotics researcher building low-cost sensors for smart agriculture.",
  personas: ["Researcher", "Mentor"],
  education: [
    {
      ...emptyEducation(),
      institution: "IIT Madras",
      level: "Master",
      degree: "M.Tech Robotics",
      start: { month: "8", year: "2022" },
      end: { month: "5", year: "2024" },
    },
    {
      ...emptyEducation(),
      institution: "Anna University",
      level: "Bachelor",
      degree: "B.E. Electronics",
      start: { month: "", year: "2018" },
      end: { month: "", year: "2022" },
    },
  ],
  experience: [
    {
      ...emptyExperience(),
      organisation: "Acme Labs",
      jobTitle: "Robotics Engineer",
      start: { month: "6", year: "2024" },
      current: true,
    },
    {
      ...emptyExperience(),
      organisation: "Globex",
      jobTitle: "Research Intern",
      start: { month: "5", year: "2021" },
      end: { month: "8", year: "2021" },
    },
  ],
  skills: ["Python", "ROS", "Embedded C"],
  languages: [
    { name: "English", level: "Fluent" },
    { name: "Tamil", level: "Native" },
  ],
  linkedin: "https://linkedin.com/in/priya-nair",
};

export default function ProfileSetupPage() {
  const router = useRouter();

  const [step, setStep] = useState(1);
  const [direction, setDirection] = useState<"fwd" | "back">("fwd");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savedNote, setSavedNote] = useState(false);
  const [errors, setErrors] = useState<FormErrors>({});
  const [form, setForm] = useState<ProfileForm>(EMPTY_FORM);

  // The username already saved on the server (not checked for "taken").
  const [savedUsername, setSavedUsername] = useState("");
  const [usernameStatus, setUsernameStatus] = useState<UsernameStatus>("idle");

  // Only sent when the person changed it, so a failed load can never clear it.
  const [avatarTouched, setAvatarTouched] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [storedResume, setStoredResume] = useState<StoredResume | null>(null);
  const [reviewReloadKey, setReviewReloadKey] = useState(0);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const avatarInput = useRef<HTMLInputElement>(null);

  // True only for the development design preview (see the effect below).
  const previewMode = useRef(false);
  // False until the saved answers have been read, so the form never shows empty and then fills in.
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  // The latest form, for handlers that run after an await.
  const formRef = useRef(form);
  formRef.current = form;

  function patch(partial: Partial<ProfileForm>) {
    setForm((current) => ({ ...current, ...partial }));
  }

  function clearError(key: string) {
    setErrors((current) => {
      if (!current[key]) return current;
      const next = { ...current };
      delete next[key];
      return next;
    });
  }

  function applyProfile(data: Parameters<typeof fromSetup>[0]) {
    const saved = fromSetup(data);
    patch({
      location: saved.location,
      about: saved.about,
      linkedin: saved.linkedin,
      portfolio: saved.portfolio,
      skills: saved.skills,
      languages: saved.languages,
      certifications: saved.certifications,
      education: saved.education,
      experience: saved.experience,
    });
  }

  function setError(key: string, message: string) {
    setErrors((current) => ({ ...current, [key]: message }));
  }

  const initials = (form.username.trim() || "U").slice(0, 2).toUpperCase();

  /* ----------------------------------------------------------- load --- */

  useEffect(() => {
    let cancelled = false;

    // Design preview (development only): /profile-setup?preview=1&step=2
    // opens any step and never calls the API, so every screen can be
    // reviewed without a signed-in session. Add &sample=1 for sample answers.
    if (process.env.NODE_ENV !== "production") {
      const params = new URLSearchParams(window.location.search);
      if (params.get("preview") === "1") {
        previewMode.current = true;
        const wanted = Number(params.get("step"));
        setStep(wanted >= 1 && wanted <= 3 ? wanted : 1);
        if (params.get("sample") === "1") {
          setForm({ ...EMPTY_FORM, ...SAMPLE_FORM });
        }
        setLoaded(true);
        return;
      }
    }

    async function loadSaved() {
      try {
        const data = await getProfileSetup({ timeoutMs: 15_000, requireComplete: true });
        if (cancelled) return;
        setForm(fromSetup(data));
        setSavedUsername(data.username);
        try {
          const last = Number(window.localStorage.getItem(STEP_KEY));
          if (last >= 1 && last <= 3) setStep(last);
        } catch {
          // Storage blocked: stay on step 1.
        }
      } catch (error) {
        if (cancelled) return;
        setLoadError(displayMessage(error, "Could not load your profile. Please try again."));
        setLoaded(true);
        return;
      }
      // The saved answers are in: the form replaces its skeleton.
      if (!cancelled) setLoaded(true);
      try {
        const stored = await getStoredResume();
        if (!cancelled) setStoredResume(stored);
      } catch {
        // No stored resume to show.
      }
    }

    loadSaved();
    return () => {
      cancelled = true;
    };
  }, [loadAttempt]);

  // Live username availability check (waits 500ms after typing stops).
  useEffect(() => {
    const value = form.username.trim();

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
  }, [form.username, savedUsername]);

  /* ----------------------------------------------------- photo + resume */

  async function chooseAvatar(file: File | undefined) {
    if (!file) return;
    setAvatarError(null);
    setAvatarBusy(true);
    try {
      patch({ avatarUrl: await fitAvatar(file) });
      setAvatarTouched(true);
    } catch (error) {
      setAvatarError(
        displayMessage(error, "We could not use that image.")
      );
    } finally {
      setAvatarBusy(false);
      // Lets the same file be picked again after a removal.
      if (avatarInput.current) avatarInput.current.value = "";
    }
  }

  function removeAvatar() {
    patch({ avatarUrl: "" });
    setAvatarTouched(true);
    setAvatarError(null);
  }

  // The server saves what the resume contains to the profile and answers with
  // the saved profile; the sections it fills are reloaded from it, so the next
  // step save keeps the saved rows (by id) instead of adding them twice. Fields
  // a resume never fills (username, photo, personas, date of birth) keep what
  // is typed here.
  async function handleResume(file: File, options: { onUploaded: () => void }): Promise<ResumeOutcome> {
    const result = await uploadResume(file, options);
    setStoredResume(result.file);
    applyProfile(result.profile);
    setReviewReloadKey((current) => current + 1);
    setErrors({});
    announceProfileUpdated();
    return { summary: describeApplied(result.applied) };
  }

  async function removeResume() {
    await deleteStoredResume();
    setStoredResume(null);
  }

  /* -------------------------------------------------------- validation */

  function validateStep1() {
    const next: FormErrors = {};
    const value = form.username.trim();

    // The date of birth is the one required answer: the law treats under-18s
    // differently, so we must know. It stays private.
    const dobProblem = dateOfBirthProblem(form.dateOfBirth);
    if (dobProblem) next.dateOfBirth = dobProblem;

    // An empty username is allowed.
    if (value !== "" && !usernameRegex.test(value)) {
      next.username =
        "Use 3–30 characters, start with a letter, and use only a-z, 0-9, dot or underscore.";
    } else if (value !== "" && usernameStatus === "taken") {
      next.username = "This username is already taken.";
    }

    setErrors(next);
    return Object.keys(next).length === 0;
  }

  function validateStep2() {
    const next: FormErrors = {};

    form.education.forEach((entry, index) => {
      for (const [field, message] of Object.entries(validateEducation(entry))) {
        if (message) next[`edu.${index}.${field}`] = message;
      }
    });
    form.experience.forEach((entry, index) => {
      for (const [field, message] of Object.entries(validateExperience(entry))) {
        if (message) next[`exp.${index}.${field}`] = message;
      }
    });

    setErrors(next);
    return Object.keys(next).length === 0;
  }

  function validateStep3() {
    const next: FormErrors = {};

    if (form.linkedin.trim() !== "" && !isValidUrl(form.linkedin.trim())) {
      next.linkedin = "Enter a valid link starting with https://";
    }
    if (form.portfolio.trim() !== "" && !isValidUrl(form.portfolio.trim())) {
      next.portfolio = "Enter a valid link starting with https://";
    }

    setErrors(next);
    return Object.keys(next).length === 0;
  }

  /* ------------------------------------------------------------- save */

  // Builds the payload for one step. Empty text is sent as "" so the server
  // clears the old value.
  function buildPayload(currentStep: number) {
    if (currentStep === 1) {
      return {
        // Empty username is not sent (it would count as a username change).
        username: form.username.trim() || undefined,
        location: form.location.trim(),
        dateOfBirth: form.dateOfBirth || undefined,
        about: form.about.trim(),
        // "" removes the picture; undefined leaves it as saved.
        avatarUrl: avatarTouched ? form.avatarUrl : undefined,
        personas: form.personas,
      };
    }

    if (currentStep === 2) {
      return {
        education: form.education,
        experience: form.experience,
      };
    }

    return {
      skills: form.skills,
      languages: form.languages.filter((language) => language.name.trim() !== ""),
      certifications: form.certifications,
      linkedin: form.linkedin.trim(),
      portfolio: form.portfolio.trim(),
    };
  }

  // Saves one step. Returns true when it worked, false when it failed.
  // The finally block always runs, so the button never gets stuck on
  // "Saving...".
  async function saveStep(currentStep: number): Promise<boolean> {
    if (previewMode.current) return true; // design preview: nothing is saved
    setSaving(true);
    setSaveError(null);
    setSavedNote(false);
    try {
      const payload = buildPayload(currentStep);
      const saved = await saveProfileStep(currentStep as 1 | 2 | 3, payload);
      setSavedUsername(saved.username);

      // Take back only what this step saved, so what the person has typed on
      // the other steps (for example from a resume) is not overwritten.
      const fresh = fromSetup(saved);
      setForm((current) => {
        if (currentStep === 1) {
          return {
            ...current,
            username: fresh.username,
            location: fresh.location,
            dateOfBirth: fresh.dateOfBirth,
            about: fresh.about,
            avatarUrl: fresh.avatarUrl,
            personas: fresh.personas,
          };
        }
        if (currentStep === 2) {
          return {
            ...current,
            education: fresh.education,
            experience: fresh.experience,
          };
        }
        return {
          ...current,
          skills: fresh.skills,
          languages: fresh.languages,
          certifications: fresh.certifications,
          linkedin: fresh.linkedin,
          portfolio: fresh.portfolio,
        };
      });
      return true;
    } catch (error) {
      setSaveError(
        displayMessage(error, "Something went wrong. Please try again.")
      );
      return false;
    } finally {
      setSaving(false);
    }
  }

  function moveTo(next: number) {
    setDirection(next > step ? "fwd" : "back");
    setStep(next);
    setSavedNote(false);
    rememberStep(next);
  }

  // Save what is on this step and stay here; the person can close the tab and
  // pick up from this step later.
  async function saveAndStay() {
    if (step === 1 && !validateStep1()) return;
    if (step === 2 && !validateStep2()) return;
    if (step === 3 && !validateStep3()) return;

    const saved = await saveStep(step);
    if (!saved) return;
    rememberStep(step);
    setSavedNote(true);
  }

  async function goNext() {
    if (step === 1 && !validateStep1()) return;
    if (step === 2 && !validateStep2()) return;

    const saved = await saveStep(step);
    if (!saved) return;

    moveTo(Math.min(3, step + 1));
  }

  function goBack() {
    setErrors({});
    setSaveError(null);
    moveTo(Math.max(1, step - 1));
  }

  // Skip: save the current step first, then go to the feed (/feed).
  async function skipSetup() {
    const saved = await saveStep(step);
    if (!saved || previewMode.current) return;
    rememberStep(null);
    router.replace("/feed");
  }

  async function finishSetup() {
    if (!validateStep3()) return;

    const saved = await saveStep(3);
    if (!saved || previewMode.current) return;
    rememberStep(null);
    router.replace("/feed");
  }

  /* ---------------------------------------------------------- preview */

  const education = savableEducation(form.education);
  const experience = savableExperience(form.experience);
  const languageNames = form.languages
    .map((language) => language.name.trim())
    .filter(Boolean);

  // What the profile strength counts, in the order shown to the person.
  const checklist = [
    { label: "Username", done: form.username.trim() !== "" },
    { label: "Location", done: form.location.trim() !== "" },
    { label: "A short intro", done: form.about.trim() !== "" },
    { label: "Your personas", done: form.personas.length > 0 },
    { label: "Education", done: education.length > 0 },
    { label: "Work experience", done: experience.length > 0 },
    { label: "Skills", done: form.skills.length > 0 },
    { label: "Languages", done: languageNames.length > 0 },
    {
      label: "A professional link",
      done: form.linkedin.trim() !== "" || form.portfolio.trim() !== "",
    },
  ];

  return (
    <main
      className={`ps-root app-theme relative flex min-h-dvh w-full flex-col overflow-clip lg:h-dvh lg:overflow-hidden ${MESH_BG} px-0 py-0 sm:px-8 sm:py-5`}
    >
      <MeshOrbs />
      <style>{SLIDE_CSS}</style>

      {/* Top bar: brand, and where you are in the three steps. */}
      <div className="relative flex shrink-0 items-center justify-between gap-4 max-sm:px-4 max-sm:py-3">
        <Link
          href="/"
          aria-label="I2HUB home"
          className="flex items-center gap-3 rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange"
        >
          <LogoMark />
          <span className="hidden font-heading text-lg font-bold tracking-tight sm:inline">
            <BrandName />
          </span>
        </Link>

        <ol
          aria-label="Profile setup steps"
          className="flex items-center gap-1 rounded-full bg-white/80 p-1 shadow-sm ring-1 ring-slate-900/5 backdrop-blur"
        >
          {STEP_TITLES.map((title, index) => {
            const number = index + 1;
            const current = number === step;
            const finished = number < step;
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
                }`}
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

      {!loaded ? (
        <SetupSkeleton />
      ) : loadError ? (
        <section className="relative mt-6 rounded-xl bg-white p-5 text-sm text-rose-700">
          <p role="alert">{loadError} Your saved profile was not changed.</p>
          <button type="button" className="mt-3 font-bold text-indigo-700" onClick={() => {
            setLoadError(null);
            setLoaded(false);
            setLoadAttempt((attempt) => attempt + 1);
          }}>
            Try again
          </button>
        </section>
      ) : (
      <div className="relative mt-0 grid min-w-0 flex-1 grid-cols-1 max-sm:grid-rows-1 gap-4 sm:mt-4 sm:gap-6 lg:min-h-0 lg:grid-cols-[320px_minmax(0,1fr)] xl:grid-cols-[360px_minmax(0,1fr)]">
        <ProfilePreview
          initials={initials}
          photoUrl={form.avatarUrl || null}
          username={form.username.trim()}
          location={form.location.trim()}
          about={form.about.trim()}
          personas={form.personas}
          education={education.map(previewEducation)}
          experience={experience.map(previewExperience)}
          skills={form.skills}
          languages={languageNames}
          hasLinkedin={form.linkedin.trim() !== ""}
          hasPortfolio={form.portfolio.trim() !== ""}
          checklist={checklist}
        />

        <section className="mx-auto flex w-full min-w-0 max-w-3xl flex-col rounded-3xl lg:min-h-0 bg-gradient-to-b from-white via-white to-brand-mist px-4 py-5 shadow-[0_30px_70px_-25px_rgba(16,42,99,0.45)] ring-1 ring-slate-900/5 max-sm:rounded-b-none max-sm:shadow-none max-sm:ring-0 sm:px-8 sm:py-7 lg:max-w-none">
          {/* Header */}
          <div className="mb-3 sm:hidden" aria-hidden="true">
            <p className="mb-1 text-xs font-semibold text-slate-500">Step {step} of 3</p>
            <div className="h-1.5 overflow-hidden rounded-full bg-slate-200">
              <div className="h-full rounded-full bg-brand-navy transition-all" style={{ width: `${(step / 3) * 100}%` }} />
            </div>
          </div>
          <header className="mb-4 flex shrink-0 items-center gap-3 sm:mb-5 sm:gap-4">
            {/* A small ring: how far through the three steps you are. */}
            <svg
              viewBox="0 0 56 56"
              className="h-12 w-12 shrink-0 max-sm:hidden sm:h-14 sm:w-14"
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
              <h1 className="font-heading text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">
                {STEP_TITLES[step - 1]}
              </h1>
              <p className="text-sm text-slate-500">
                {STEP_DESCRIPTIONS[step - 1]}{" "}
                <span className="font-medium text-emerald-700">
                  Everything here is optional.
                </span>
              </p>
            </div>
          </header>

          {/* Only this area scrolls, and only when a step is taller than the screen. */}
          <div className="min-w-0 pb-2 max-sm:flex-1 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:overflow-x-hidden lg:pr-3">
            <div key={step} className={direction === "fwd" ? "ps-fwd" : "ps-back"}>
              {step === 1 && (
                <>
                <StepAbout
                  form={form}
                  patch={patch}
                  errors={errors}
                  clearError={clearError}
                  usernameStatus={usernameStatus}
                  initials={initials}
                  avatar={{
                    inputRef: avatarInput,
                    busy: avatarBusy,
                    error: avatarError,
                    choose: chooseAvatar,
                    remove: removeAvatar,
                  }}
                  onResume={handleResume}
                  storedResume={storedResume}
                  onRemoveResume={removeResume}
                />
                <ResumeReview
                  reloadKey={reviewReloadKey}
                  onProfileChanged={(profile) => applyProfile(profile)}
                />
                </>
              )}
              {step === 2 && (
                <StepBackground
                  form={form}
                  patch={patch}
                  errors={errors}
                  clearError={clearError}
                />
              )}
              {step === 3 && (
                <StepSkills
                  form={form}
                  patch={patch}
                  errors={errors}
                  clearError={clearError}
                  setError={setError}
                />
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
          <div className="mt-4 flex shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t border-slate-100 pt-4 sm:pt-5 max-sm:sticky max-sm:bottom-0 max-sm:z-10 max-sm:-mx-4 max-sm:-mb-5 max-sm:bg-white/95 max-sm:px-4 max-sm:pb-4 max-sm:backdrop-blur">
            <button
              type="button"
              onClick={skipSetup}
              disabled={saving}
              className="whitespace-nowrap rounded-lg px-3 py-2 text-sm font-semibold text-slate-600 transition-colors duration-200 hover:bg-slate-100 hover:text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange disabled:opacity-50"
            >
              Skip for now
            </button>

            <div className="flex items-center gap-3">
              {savedNote && (
                <span
                  role="status"
                  className="hidden text-xs font-semibold text-emerald-700 sm:inline"
                >
                  Saved. You can continue later.
                </span>
              )}
              <button
                type="button"
                onClick={saveAndStay}
                disabled={saving}
                className="h-11 rounded-xl border border-brand-navy/30 bg-white px-5 text-sm font-semibold text-brand-navy transition duration-200 hover:bg-brand-mist focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-orange/40 disabled:opacity-50"
              >
                {saving ? "Saving..." : "Save"}
              </button>
              {step > 1 && (
                <button
                  type="button"
                  onClick={goBack}
                  disabled={saving}
                  className="h-10 rounded-xl border border-slate-300 bg-white px-4 sm:h-11 sm:px-5 text-sm font-semibold text-slate-700 transition duration-200 hover:bg-slate-50 disabled:opacity-50"
                >
                  Back
                </button>
              )}

              {step < 3 ? (
                <button
                  type="button"
                  onClick={goNext}
                  disabled={saving}
                  className="flex h-10 items-center gap-2 rounded-xl bg-brand-navy px-5 sm:h-11 sm:px-6 text-sm font-semibold text-white shadow-md shadow-brand-navy/25 transition duration-200 hover:bg-brand-ink focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-orange/40 disabled:opacity-60"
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
                  className="h-10 rounded-xl bg-brand-navy px-5 sm:h-11 sm:px-6 text-sm font-semibold text-white shadow-md shadow-brand-navy/25 transition hover:bg-brand-ink focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-orange/40 disabled:opacity-60"
                >
                  {saving ? "Saving..." : "Finish"}
                </button>
              )}
            </div>
          </div>
        </section>
      </div>
      )}
    </main>
  );
}
