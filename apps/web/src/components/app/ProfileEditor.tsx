"use client";

import { Camera, Check, MapPin } from "lucide-react";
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
import { EDIT_PROFILE_EVENT, announceProfileUpdated } from "./profileEvents";

/**
 * Edit the whole profile after setup: About me, the career timeline, and
 * skills and links together in one dialog — a single "Edit Profile" option
 * opens every detail at once, and one Save persists all of it through the
 * same API as profile setup. It opens over whatever screen the person is on,
 * loads their saved profile, saves every step, then tells the screens that
 * show the profile to reload. Profile setup itself is only the first-time
 * walk-through; changing things later happens here.
 */

const TITLE = "Edit Profile";

const ABOUT_MAX = 3000;

export default function ProfileEditor() {
  const [open, setOpen] = useState(false);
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

  // Open on request (the section hint is ignored — every request opens the
  // one combined editor): reset, then load the saved profile to edit.
  useEffect(() => {
    const openDialog = () => {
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
    if (Object.keys(problems).length > 0) return;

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

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm">
      <div role="dialog" aria-modal="true" aria-label={TITLE} className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <h2 className="text-base font-extrabold text-[#0F172A]">{TITLE}</h2>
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

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5">
          {loadError ? (
            <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">{loadError}</p>
          ) : !form ? (
            <p className="py-10 text-center text-sm text-slate-500">Loading…</p>
          ) : (
            <div className="space-y-6">
              {aboutFields}

              <hr className="border-slate-200" />
              <section aria-label="Career timeline" className="space-y-3">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">Career timeline</h3>
                <StepBackground form={form} patch={patch} errors={errors} clearError={clearError} />
              </section>

              <hr className="border-slate-200" />
              <section aria-label="Certifications" className="space-y-3">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">Certifications</h3>
                {certificationsFields}
              </section>

              <hr className="border-slate-200" />
              <section aria-label="Skills and links" className="space-y-3">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">Skills &amp; links</h3>
                <StepSkills form={form} patch={patch} errors={errors} clearError={clearError} setError={setError} />
              </section>
            </div>
          )}
        </div>

        <div className="border-t border-slate-200 px-5 py-3">
          {saveError ? <p role="alert" className="mb-2 text-sm font-medium text-rose-700">{saveError}</p> : null}
          <div className="flex items-center justify-between gap-3">
            <p className="hidden text-xs text-[#565e74] sm:block">Every section saves together.</p>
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
