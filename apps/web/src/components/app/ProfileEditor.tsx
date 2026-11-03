"use client";

import { Award, Briefcase, Camera, Check, GraduationCap, MapPin, Sparkles, UserRound, type LucideIcon } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { fromSetup } from "@/app/profile-setup/fromSetup";
import { PERSONAS, type FormErrors, type ProfileForm } from "@/app/profile-setup/constants";
import { inputClass, labelClass } from "@/app/profile-setup/ui";
import StepBackground from "@/app/profile-setup/StepBackground";
import StepSkills from "@/app/profile-setup/StepSkills";
import { getProfileSetup, saveProfileStep } from "@/lib/api/profileSetup";
import { fitAvatar } from "@/lib/image/avatar";
import { validateEducation, validateExperience } from "@/lib/profile/entries";
import { isValidUrl } from "@/lib/validation/profileSetup";

import Avatar from "./Avatar";
import CertificationsEditor, { validateCertifications } from "./CertificationsEditor";
import { EDIT_PROFILE_EVENT, announceProfileUpdated, type ProfileSection } from "./profileEvents";

/**
 * Edit one part of the profile after setup: About me, education, work
 * experience, certifications, or skills and links. It opens over whatever screen the person is on (any Edit
 * button asks for it with `editProfileSection`), loads their saved profile,
 * saves only that section through the same API as profile setup, then tells the
 * screens that show the profile to reload. Profile setup itself is only the
 * first-time walk-through; changing things later happens here.
 */

const TITLES: Record<ProfileSection, string> = {
  about: "Edit about you",
  education: "Edit education",
  experience: "Edit work experience",
  certifications: "Edit certifications",
  skills: "Edit skills & links",
  all: "Edit profile info",
};

const ABOUT_MAX = 3000;

/** The editor's section list on the left of the full-profile view. */
const RAIL: readonly { id: string; label: string; Icon: LucideIcon }[] = [
  { id: "pe-about", label: "About you", Icon: UserRound },
  { id: "pe-education", label: "Education", Icon: GraduationCap },
  { id: "pe-experience", label: "Work experience", Icon: Briefcase },
  { id: "pe-certifications", label: "Certifications", Icon: Award },
  { id: "pe-skills", label: "Skills & links", Icon: Sparkles },
];

/** The header tile: the same icons as the rail, so a section looks the same wherever it is named. */
const SECTION_ICON: Record<ProfileSection, LucideIcon> = {
  about: UserRound,
  education: GraduationCap,
  experience: Briefcase,
  certifications: Award,
  skills: Sparkles,
  all: UserRound,
};

/** One section of the full-profile view: a white card with an icon tile, a title and one line of help. */
function Block({ id, Icon, tile, title, text, children }: { id: string; Icon: LucideIcon; tile: string; title: string; text: string; children: ReactNode }) {
  return (
    <section id={id} aria-label={title} className="scroll-mt-2 rounded-2xl border border-[#e3e9fb] bg-white p-5 shadow-[0_1px_2px_rgba(30,27,75,0.04)]">
      <div className="mb-5 flex items-center gap-3">
        <span aria-hidden="true" className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${tile}`}>
          <Icon className="h-5 w-5" strokeWidth={1.9} />
        </span>
        <div className="min-w-0">
          <h3 className="font-heading text-[16px] font-bold leading-tight text-[#0b1c30]">{title}</h3>
          <p className="text-[13px] text-[#565e74]">{text}</p>
        </div>
      </div>
      {children}
    </section>
  );
}

export default function ProfileEditor() {
  const [section, setSection] = useState<ProfileSection | null>(null);
  const [form, setForm] = useState<ProfileForm | null>(null);
  const [errors, setErrors] = useState<FormErrors>({});
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // Only sent when the photo was changed here, so it is never cleared by accident.
  const [avatarTouched, setAvatarTouched] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  function close() {
    setSection(null);
  }

  // Open on request: reset, then load the saved profile to edit.
  useEffect(() => {
    const open = (event: Event) => {
      const wanted = (event as CustomEvent<ProfileSection>).detail;
      setSection(wanted);
      setForm(null);
      setErrors({});
      setLoadError(null);
      setSaveError(null);
      setAvatarTouched(false);
      setAvatarError(null);
      getProfileSetup()
        .then((data) => setForm(fromSetup(data)))
        .catch((e: unknown) => setLoadError(e instanceof Error ? e.message : "Could not load your profile."));
    };
    window.addEventListener(EDIT_PROFILE_EVENT, open);
    return () => window.removeEventListener(EDIT_PROFILE_EVENT, open);
  }, []);

  useEffect(() => {
    if (!section) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !saving && setSection(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [section, saving]);

  if (!section) return null;

  const patch = (partial: Partial<ProfileForm>) => setForm((current) => (current ? { ...current, ...partial } : current));
  const clearError = (key: string) =>
    setErrors((current) => {
      if (!current[key]) return current;
      const next = { ...current };
      delete next[key];
      return next;
    });
  const setError = (key: string, message: string) => setErrors((current) => ({ ...current, [key]: message }));

  async function choosePhoto(file: File | undefined) {
    if (!file) return;
    setAvatarError(null);
    try {
      patch({ avatarUrl: await fitAvatar(file) });
      setAvatarTouched(true);
    } catch (error) {
      setAvatarError(error instanceof Error ? error.message : "We could not use that image.");
    } finally {
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  function validate(current: ProfileForm): FormErrors {
    const next: FormErrors = {};
    if (section === "education" || section === "all") {
      current.education.forEach((entry, index) => {
        for (const [field, message] of Object.entries(validateEducation(entry))) {
          if (message) next[`edu.${index}.${field}`] = message;
        }
      });
    }
    if (section === "experience" || section === "all") {
      current.experience.forEach((entry, index) => {
        for (const [field, message] of Object.entries(validateExperience(entry))) {
          if (message) next[`exp.${index}.${field}`] = message;
        }
      });
    }
    if (section === "certifications" || section === "all") {
      Object.assign(next, validateCertifications(current.certifications));
    }
    if (section === "skills" || section === "all") {
      if (current.linkedin.trim() !== "" && !isValidUrl(current.linkedin.trim())) {
        next.linkedin = "Enter a valid link starting with https://";
      }
      if (current.portfolio.trim() !== "" && !isValidUrl(current.portfolio.trim())) {
        next.portfolio = "Enter a valid link starting with https://";
      }
    }
    return next;
  }

  async function save() {
    if (!form || !section) return;
    const problems = validate(form);
    setErrors(problems);
    if (Object.keys(problems).length > 0) return;

    setSaving(true);
    setSaveError(null);
    try {
      if (section === "all") {
        // One save for the whole profile: the three steps, in order.
        await saveProfileStep(1, {
          location: form.location.trim(),
          about: form.about.trim(),
          avatarUrl: avatarTouched ? form.avatarUrl : undefined,
          personas: form.personas,
        });
        await saveProfileStep(2, { education: form.education, experience: form.experience });
        await saveProfileStep(3, {
          skills: form.skills,
          languages: form.languages.filter((language) => language.name.trim() !== ""),
          linkedin: form.linkedin.trim(),
          portfolio: form.portfolio.trim(),
          certifications: form.certifications,
        });
      } else if (section === "about") {
        await saveProfileStep(1, {
          // The username is not changed here; leaving it out keeps it as saved.
          location: form.location.trim(),
          about: form.about.trim(),
          avatarUrl: avatarTouched ? form.avatarUrl : undefined,
          personas: form.personas,
        });
      } else if (section === "certifications") {
        // Only the certifications travel; skills, languages and links stay as they are.
        await saveProfileStep(3, { certifications: form.certifications });
      } else if (section === "education" || section === "experience") {
        // Both lists travel in step 2; the one not being edited goes back exactly as it was loaded.
        await saveProfileStep(2, { education: form.education, experience: form.experience });
      } else {
        await saveProfileStep(3, {
          skills: form.skills,
          languages: form.languages.filter((language) => language.name.trim() !== ""),
          linkedin: form.linkedin.trim(),
          portfolio: form.portfolio.trim(),
        });
      }
      announceProfileUpdated();
      close();
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "Something went wrong. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  const words = form && form.about.trim() !== "" ? form.about.trim().split(/\s+/).length : 0;

  const wide = section === "all";
  const SectionIcon = SECTION_ICON[section];

  // The bio meter only becomes a warning when it is nearly full, so a normal
  // bio never reads as an error.
  const aboutUsed = form?.about.length ?? 0;
  const aboutRatio = Math.min(1, aboutUsed / ABOUT_MAX);
  const aboutNearLimit = aboutUsed >= ABOUT_MAX * 0.9;
  const aboutCount = aboutUsed >= ABOUT_MAX ? "text-rose-600" : aboutNearLimit ? "text-amber-600" : "text-[#565e74]";
  const aboutMeter = aboutUsed >= ABOUT_MAX ? "bg-rose-500" : aboutNearLimit ? "bg-amber-400" : "bg-[#3525cd]";

  const aboutFields = form ? (
    <div className="space-y-5">
      {/* The photo is the loudest thing on a profile, so it gets a band of its
          own: picture, handle and one clear control, not a bare avatar row. */}
      <div className="rounded-2xl border border-[#e3e9fb] bg-gradient-to-br from-[#f7f8ff] via-[#f8faff] to-[#eef4ff] p-4 sm:p-5">
        <div className="flex items-start gap-4">
          <Avatar src={form.avatarUrl} name={form.username} size={72} className="ring-4 ring-white shadow-sm" />
          <div className="min-w-0 flex-1">
            <p className="truncate font-heading text-[15px] font-bold text-[#0b1c30]">@{form.username}</p>
            <p className="mt-0.5 text-xs leading-5 text-[#565e74]">JPG, PNG or WebP. We crop it to a square for you.</p>
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              <label className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-xl bg-[#3525cd] px-3 text-xs font-bold text-white shadow-sm shadow-indigo-600/20 transition-colors hover:bg-[#2b1ea8] focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[#3525cd]">
                <Camera className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                {form.avatarUrl ? "Change photo" : "Add photo"}
                <input
                  ref={fileInput}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="sr-only"
                  onChange={(e) => choosePhoto(e.target.files?.[0])}
                />
              </label>
              {form.avatarUrl ? (
                <button
                  type="button"
                  onClick={() => {
                    patch({ avatarUrl: "" });
                    setAvatarTouched(true);
                  }}
                  className="inline-flex min-h-[36px] cursor-pointer items-center rounded-xl px-2.5 text-xs font-bold text-[#565e74] transition-colors hover:bg-white/70 hover:text-rose-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#3525cd]"
                >
                  Remove
                </button>
              ) : null}
            </div>
            {avatarError ? <p role="alert" className="mt-1.5 text-xs font-medium text-rose-600">{avatarError}</p> : null}
          </div>
        </div>
      </div>

      <div className="space-y-5">
        <div>
          <label htmlFor="edit-location" className={labelClass}>Location</label>
          <div className="relative">
            <MapPin className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" strokeWidth={2} aria-hidden="true" />
            <input id="edit-location" value={form.location} onChange={(e) => patch({ location: e.target.value })} placeholder="City, State" className={`${inputClass()} pl-10`} />
          </div>
          <p className="mt-1 text-xs text-[#565e74]">City and state, so people nearby can find you.</p>
        </div>

        <fieldset>
          <legend className={labelClass}>I am a</legend>
          <div className="flex flex-wrap gap-2">
            {PERSONAS.map((persona) => {
              const on = form.personas.includes(persona);
              return (
                <button
                  key={persona}
                  type="button"
                  aria-pressed={on}
                  onClick={() => patch({ personas: on ? form.personas.filter((p) => p !== persona) : [...form.personas, persona] })}
                  className={`inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-full border px-3.5 text-xs font-bold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3525cd] ${
                    on
                      ? "border-[#3525cd] bg-[#3525cd] text-white shadow-sm shadow-indigo-600/20"
                      : "border-slate-300 bg-white text-slate-700 hover:border-[#3525cd] hover:text-[#3525cd]"
                  }`}
                >
                  {on ? <Check className="h-3.5 w-3.5" strokeWidth={3} aria-hidden="true" /> : null}
                  {persona}
                </button>
              );
            })}
          </div>
          <p className="mt-2 text-xs text-[#565e74]">Choose all that apply. They show on your profile.</p>
        </fieldset>

        <div>
          <div className="flex items-baseline justify-between gap-3">
            <label htmlFor="edit-about" className="block text-[13px] font-semibold text-slate-700">About me</label>
            <span className="text-[11px] font-semibold tabular-nums text-[#565e74]">
              {words} {words === 1 ? "word" : "words"}
            </span>
          </div>
          <textarea
            id="edit-about"
            value={form.about}
            onChange={(e) => patch({ about: e.target.value })}
            maxLength={ABOUT_MAX}
            rows={6}
            aria-describedby="edit-about-help edit-about-count"
            placeholder="Who you are, what you work on, and what you want to connect about."
            className={`${inputClass()} h-auto min-h-[9rem] resize-y py-2.5 leading-6`}
          />
          <div className="mt-1.5 flex items-center justify-between gap-3">
            <p id="edit-about-help" className="text-xs leading-5 text-[#565e74]">A short introduction is enough. You can change it any time.</p>
            <span id="edit-about-count" className={`shrink-0 text-[11px] font-semibold tabular-nums ${aboutCount}`}>
              {aboutUsed}/{ABOUT_MAX}
            </span>
          </div>
          <div aria-hidden="true" className="mt-2 h-1 overflow-hidden rounded-full bg-[#e8edfb]">
            <div className={`h-full rounded-full transition-all duration-300 ${aboutMeter}`} style={{ width: `${aboutRatio * 100}%` }} />
          </div>
        </div>
      </div>
    </div>
  ) : null;

  const certificationsFields = form ? (
    <CertificationsEditor value={form.certifications} onChange={(certifications) => patch({ certifications })} errors={errors} clearError={clearError} />
  ) : null;

  // One part of the editor, or all of them as cards. `only` keeps the education and work lists apart.
  const body = loadError ? (
    <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">{loadError}</p>
  ) : !form ? (
    <p className="py-10 text-center text-sm text-slate-500">Loading…</p>
  ) : wide ? (
    <div className="space-y-5">
      <Block id="pe-about" Icon={UserRound} tile="bg-[#eceaff] text-[#3525cd]" title="About you" text="Your photo, where you are and a short introduction.">
        {aboutFields}
      </Block>
      <Block id="pe-education" Icon={GraduationCap} tile="bg-[#e3f5e6] text-[#128807]" title="Education" text="Schools, colleges and courses.">
        <StepBackground form={form} only="education" heading={false} patch={patch} errors={errors} clearError={clearError} />
      </Block>
      <Block id="pe-experience" Icon={Briefcase} tile="bg-[#ffeedb] text-[#b45f06]" title="Work experience" text="Jobs, internships and projects.">
        <StepBackground form={form} only="experience" heading={false} patch={patch} errors={errors} clearError={clearError} />
      </Block>
      <Block id="pe-certifications" Icon={Award} tile="bg-[#ffe3e3] text-[#c62828]" title="Certifications" text="Credentials you have earned.">
        {certificationsFields}
      </Block>
      <Block id="pe-skills" Icon={Sparkles} tile="bg-[#e0f2fe] text-[#0369a1]" title="Skills & links" text="What you are good at, languages, and where to find your work.">
        <StepSkills form={form} patch={patch} errors={errors} clearError={clearError} setError={setError} />
      </Block>
    </div>
  ) : section === "about" ? (
    aboutFields
  ) : section === "certifications" ? (
    certificationsFields
  ) : section === "education" || section === "experience" ? (
    <StepBackground form={form} only={section} patch={patch} errors={errors} clearError={clearError} />
  ) : (
    <StepSkills form={form} patch={patch} errors={errors} clearError={clearError} setError={setError} />
  );

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-900/60 p-3 backdrop-blur-sm sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={TITLES[section]}
        className={`flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-3xl bg-white shadow-2xl ${wide ? "max-w-4xl" : "max-w-2xl"}`}
      >
        <div className="flex items-center gap-3.5 border-b border-[#e8edfb] px-5 py-4 sm:px-6">
          <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#eceaff] text-[#3525cd]">
            <SectionIcon className="h-5 w-5" strokeWidth={1.9} />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="font-heading text-[15px] font-bold leading-tight text-[#0b1c30] sm:text-lg">{TITLES[section]}</h2>
            <p className="hidden truncate text-[13px] text-[#565e74] sm:block">{wide ? "Everything other members see on your profile." : "Changes show on your profile as soon as you save."}</p>
          </div>
          <button
            type="button"
            onClick={close}
            disabled={saving}
            aria-label="Close editor"
            className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3525cd]"
          >
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </div>

        {wide ? (
          <div className="flex min-h-0 flex-1">
            <nav aria-label="Profile sections" className="hidden w-52 shrink-0 flex-col gap-1 border-r border-[#e8edfb] bg-white p-3 md:flex">
              {RAIL.map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" })}
                  className="flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-[14px] font-semibold text-[#2b3a55] transition-colors hover:bg-[#eceaff] hover:text-[#3525cd] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#3525cd]"
                >
                  <Icon className="h-[18px] w-[18px]" strokeWidth={1.9} aria-hidden="true" />
                  {label}
                </button>
              ))}
            </nav>
            <div className="min-h-0 flex-1 overflow-y-auto bg-[#f6f8ff] px-4 py-5 sm:px-6">{body}</div>
          </div>
        ) : (
          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-6">{body}</div>
        )}

        <div className="border-t border-[#e8edfb] bg-white px-5 py-3.5 sm:px-6">
          {saveError ? <p role="alert" className="mb-2 text-sm font-medium text-rose-700">{saveError}</p> : null}
          <div className="flex items-center justify-between gap-3">
            <p className="hidden text-xs text-[#565e74] sm:block">{wide ? "Every section saves together." : "Only this part of your profile is saved."}</p>
            <div className="ml-auto flex w-full gap-2 sm:w-auto">
              <button type="button" onClick={close} disabled={saving} className="min-h-[44px] flex-1 cursor-pointer whitespace-nowrap rounded-xl px-4 text-sm font-bold text-slate-600 transition-colors hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#3525cd] sm:flex-none">
                Cancel
              </button>
              <button
                type="button"
                onClick={save}
                disabled={saving || !form}
                className="min-h-[44px] flex-1 cursor-pointer whitespace-nowrap rounded-xl bg-[#3525cd] px-4 text-sm font-bold text-white shadow-md shadow-indigo-600/20 transition-colors hover:bg-[#2b1ea8] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3525cd] disabled:cursor-not-allowed disabled:opacity-50 sm:flex-none sm:px-6"
              >
                {saving ? "Saving…" : "Save changes"}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
