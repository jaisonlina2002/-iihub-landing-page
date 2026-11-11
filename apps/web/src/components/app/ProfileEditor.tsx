"use client";

import { Award, Briefcase, Camera, Check, GraduationCap, MapPin, Sparkles, User } from "lucide-react";
import { useEffect, useRef, useState } from "react";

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
import { SkeletonLine, SkeletonRegion } from '@/components/ui/Skeleton';

/**
 * Edit the whole profile after setup: a left rail picks the section - About
 * you, Education, Work experience, Certifications, Skills & links - and the
 * pane on the right draws only that one, with its own heading. A single
 * "Edit Profile" option opens the editor (on the section that was asked
 * for), and one Save persists every section through the same API as profile
 * setup, so switching sections never loses an edit. It opens over whatever
 * screen the person is on, loads their saved profile, saves every step, then
 * tells the screens that show the profile to reload. Profile setup itself is
 * only the first-time walk-through; changing things later happens here.
 */

const TITLE = "Edit profile info";

const ABOUT_MAX = 3000;

/** The editor's own sections: what the left rail offers, in order. */
type EditorSection = Exclude<ProfileSection, "all">;

const SECTIONS: {
  id: EditorSection;
  label: string;
  Icon: typeof User;
  title: string;
  blurb: string;
}[] = [
  {
    id: "about",
    label: "About you",
    Icon: User,
    title: "About you",
    blurb: "Your photo, where you are and a short introduction.",
  },
  {
    id: "education",
    label: "Education",
    Icon: GraduationCap,
    title: "Education",
    blurb: "Where you studied and what you made of it.",
  },
  {
    id: "experience",
    label: "Work experience",
    Icon: Briefcase,
    title: "Work experience",
    blurb: "Where you have worked and what you did there.",
  },
  {
    id: "certifications",
    label: "Certifications",
    Icon: Award,
    title: "Certifications",
    blurb: "The certificates you have earned, with their links.",
  },
  {
    id: "skills",
    label: "Skills & links",
    Icon: Sparkles,
    title: "Skills & links",
    blurb: "What you do, the languages you speak and where to find you.",
  },
];

/** Which section a validation message belongs to, so Save can take you to it. */
function sectionForKey(key: string): EditorSection {
  if (key.startsWith("edu.")) return "education";
  if (key.startsWith("exp.")) return "experience";
  if (key.startsWith("cert.")) return "certifications";
  return "skills"; // skills, languages, linkedin, portfolio
}

export default function ProfileEditor() {
  const [open, setOpen] = useState(false);
  /** Which section of the five the left rail has picked. */
  const [section, setSection] = useState<EditorSection>("about");
  /**
   * A specific "Edit" (one card's or one list's) opens in locked mode: only
   * that section is shown, no section rail. The rail appears only for the
   * full-profile edit, which is launched from Settings' profile card.
   */
  const [locked, setLocked] = useState(false);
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
    setOpen(false);
  }

  // Open on request: reset, pick the section that was asked for (an "all"
  // or missing hint starts at About you), then load the saved profile.
  useEffect(() => {
    const openDialog = (event: Event) => {
      const hint = (event as CustomEvent<ProfileSection | undefined>).detail;
      const one = hint && hint !== "all" ? (hint as EditorSection) : null;
      setLocked(one !== null);
      setSection(one ?? "about");
      setOpen(true);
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
    window.addEventListener(EDIT_PROFILE_EVENT, openDialog);
    return () => window.removeEventListener(EDIT_PROFILE_EVENT, openDialog);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !saving && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, saving]);

  if (!open) return null;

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
    current.education.forEach((entry, index) => {
      for (const [field, message] of Object.entries(validateEducation(entry))) {
        if (message) next[`edu.${index}.${field}`] = message;
      }
    });
    current.experience.forEach((entry, index) => {
      for (const [field, message] of Object.entries(validateExperience(entry))) {
        if (message) next[`exp.${index}.${field}`] = message;
      }
    });
    Object.assign(next, validateCertifications(current.certifications));
    if (current.linkedin.trim() !== "" && !isValidUrl(current.linkedin.trim())) {
      next.linkedin = "Enter a valid link starting with https://";
    }
    if (current.portfolio.trim() !== "" && !isValidUrl(current.portfolio.trim())) {
      next.portfolio = "Enter a valid link starting with https://";
    }
    return next;
  }

  async function save() {
    if (!form) return;
    const problems = validate(form);
    setErrors(problems);
    const first = Object.keys(problems)[0];
    if (first) {
      // The message belongs to one section: go there so it is on screen.
      setSection(sectionForKey(first));
      return;
    }

    setSaving(true);
    setSaveError(null);
    try {
      // One Save, all three steps: about, then timeline, then skills — the
      // form was edited as one page, so it is persisted as one page.
      await saveProfileStep(1, {
        // The username is not changed here; leaving it out keeps it as saved.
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
      announceProfileUpdated();
      close();
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "Something went wrong. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  const words = form && form.about.trim() !== "" ? form.about.trim().split(/\s+/).length : 0;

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

  /** The one section the pane draws; every edit lives in `form`, so switching costs nothing. */
  const sectionBody = (id: EditorSection) => {
    if (!form) return null;
    if (id === "about") return aboutFields;
    if (id === "education" || id === "experience") {
      return (
        <StepBackground only={id} heading={false} form={form} patch={patch} errors={errors} clearError={clearError} />
      );
    }
    if (id === "certifications") return certificationsFields;
    return <StepSkills form={form} patch={patch} errors={errors} clearError={clearError} setError={setError} />;
  };

  const active = SECTIONS.find((item) => item.id === section) ?? SECTIONS[0];

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm">
      <div role="dialog" aria-modal="true" aria-label={locked ? `Edit ${active.label}` : TITLE} className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div className="flex min-w-0 items-center gap-3">
            <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#e5e8ff] text-[#3525cd]">
              <User className="h-5 w-5" strokeWidth={2} />
            </span>
            <div className="min-w-0">
              <h2 className="text-base font-extrabold text-[#0F172A]">{locked ? `Edit ${active.label}` : TITLE}</h2>
              <p className="mt-0.5 text-xs leading-5 text-[#565e74]">
                {locked ? "Only this section is being edited here." : "Everything other members see on your profile."}
              </p>
            </div>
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

        {/* The left rail picks the section; the pane on the right draws only
            that one. A row of pills on small screens, a sidebar from sm up.
            In locked mode (a single card's Edit) there is no rail at all. */}
        <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
          {locked ? null : (
            <nav
              aria-label="Profile sections"
              className="flex shrink-0 gap-1 overflow-x-auto border-b border-slate-200 px-3 py-2 sm:w-56 sm:flex-col sm:gap-1 sm:overflow-visible sm:border-b-0 sm:border-r sm:px-3 sm:py-4"
            >
            {SECTIONS.map((item) => {
              const on = item.id === section;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSection(item.id)}
                  aria-current={on ? "true" : undefined}
                  className={`flex shrink-0 cursor-pointer items-center gap-2.5 whitespace-nowrap rounded-xl px-3 py-2.5 text-sm font-bold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3525cd] ${
                    on ? "bg-[#eef2ff] text-[#3525cd]" : "text-[#0b1c30] hover:bg-[#f8fafc] hover:text-[#3525cd]"
                  }`}
                >
                  <item.Icon className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
                  {item.label}
                </button>
              );
            })}
            </nav>
          )}

          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-5 sm:py-5">
            {loadError ? (
              <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">{loadError}</p>
            ) : !form ? (
              <SkeletonRegion label="Loading your profile…" testId="profile-editor-skeleton">
                <div className="space-y-5 rounded-2xl border border-[#e3e9fb] bg-white p-4 sm:p-5">
                  <SkeletonLine className="h-5 w-1/3" />
                  {[0, 1, 2].map((i) => (
                    <div key={i} className="space-y-1.5">
                      <SkeletonLine className="h-3 w-24" />
                      <SkeletonLine soft className="h-11 w-full rounded-xl" />
                    </div>
                  ))}
                </div>
              </SkeletonRegion>
            ) : (
              <section
                aria-labelledby={`edit-${active.id}-heading`}
                className="space-y-5 rounded-2xl border border-[#e3e9fb] bg-white p-4 sm:p-5"
              >
                <div className="flex items-start gap-3">
                  <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#eef2ff] text-[#3525cd]">
                    <active.Icon className="h-5 w-5" strokeWidth={2} />
                  </span>
                  <div className="min-w-0">
                    <h3 id={`edit-${active.id}-heading`} className="font-heading text-[15px] font-bold text-[#0b1c30]">
                      {active.title}
                    </h3>
                    <p className="mt-0.5 text-xs leading-5 text-[#565e74]">{active.blurb}</p>
                  </div>
                </div>
                {sectionBody(active.id)}
              </section>
            )}
          </div>
        </div>

        <div className="border-t border-slate-200 px-5 py-3">
          {saveError ? <p role="alert" className="mb-2 text-sm font-medium text-rose-700">{saveError}</p> : null}
          <div className="flex items-center justify-between gap-3">
            <p className="hidden text-xs text-[#565e74] sm:block">{locked ? null : "Every section saves together."}</p>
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
