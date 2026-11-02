"use client";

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
};

const ABOUT_MAX = 3000;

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
    if (section === "education") {
      current.education.forEach((entry, index) => {
        for (const [field, message] of Object.entries(validateEducation(entry))) {
          if (message) next[`edu.${index}.${field}`] = message;
        }
      });
    }
    if (section === "experience") {
      current.experience.forEach((entry, index) => {
        for (const [field, message] of Object.entries(validateExperience(entry))) {
          if (message) next[`exp.${index}.${field}`] = message;
        }
      });
    }
    if (section === "certifications") {
      Object.assign(next, validateCertifications(current.certifications));
    }
    if (section === "skills") {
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
      if (section === "about") {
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

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm">
      <div role="dialog" aria-modal="true" aria-label={TITLES[section]} className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <h2 className="text-base font-extrabold text-[#0F172A]">{TITLES[section]}</h2>
          <button
            type="button"
            onClick={close}
            disabled={saving}
            aria-label="Close editor"
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5">
          {loadError ? (
            <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">{loadError}</p>
          ) : !form ? (
            <p className="py-10 text-center text-sm text-slate-500">Loading…</p>
          ) : section === "about" ? (
            <div className="space-y-5">
              <div className="flex items-center gap-4">
                <Avatar src={form.avatarUrl} name={form.username} size={64} />
                <div>
                  <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" id="edit-photo" onChange={(e) => choosePhoto(e.target.files?.[0])} />
                  <label htmlFor="edit-photo" className="inline-flex min-h-[36px] cursor-pointer items-center rounded-xl border border-slate-300 px-3 text-xs font-bold text-slate-700 hover:bg-slate-50">
                    {form.avatarUrl ? "Change photo" : "Add photo"}
                  </label>
                  {form.avatarUrl ? (
                    <button type="button" onClick={() => { patch({ avatarUrl: "" }); setAvatarTouched(true); }} className="ml-2 cursor-pointer text-xs font-bold text-rose-600 hover:underline">
                      Remove
                    </button>
                  ) : null}
                  {avatarError ? <p role="alert" className="mt-1 text-xs font-medium text-rose-600">{avatarError}</p> : null}
                </div>
              </div>

              <div>
                <label htmlFor="edit-location" className={labelClass}>Location</label>
                <input id="edit-location" value={form.location} onChange={(e) => patch({ location: e.target.value })} placeholder="City, State" className={inputClass()} />
              </div>

              <div>
                <label htmlFor="edit-about" className={labelClass}>About me</label>
                <textarea
                  id="edit-about"
                  value={form.about}
                  onChange={(e) => patch({ about: e.target.value })}
                  maxLength={ABOUT_MAX}
                  rows={5}
                  placeholder="Who you are, what you work on, and what you want to connect about."
                  className={`${inputClass()} h-auto min-h-[7rem] resize-y py-2.5`}
                />
                <p className="mt-1 text-right text-xs text-slate-500">
                  {words} {words === 1 ? "word" : "words"} · {form.about.length}/{ABOUT_MAX}
                </p>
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
                        className={`cursor-pointer rounded-full border px-3.5 py-1.5 text-xs font-bold transition ${
                          on ? "border-indigo-600 bg-indigo-600 text-white" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                        }`}
                      >
                        {persona}
                      </button>
                    );
                  })}
                </div>
              </fieldset>
              <p className="text-xs text-slate-500">Your username stays the same here; it can only be changed when you first set up your profile.</p>
            </div>
          ) : section === "certifications" ? (
            <CertificationsEditor
              value={form.certifications}
              onChange={(certifications) => patch({ certifications })}
              errors={errors}
              clearError={clearError}
            />
          ) : section === "education" || section === "experience" ? (
            <StepBackground form={form} only={section} patch={patch} errors={errors} clearError={clearError} />
          ) : (
            <StepSkills form={form} patch={patch} errors={errors} clearError={clearError} setError={setError} />
          )}
        </div>

        <div className="border-t border-slate-200 px-5 py-3">
          {saveError ? <p role="alert" className="mb-2 text-sm font-medium text-rose-700">{saveError}</p> : null}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={close} disabled={saving} className="min-h-[40px] cursor-pointer rounded-xl border border-slate-300 px-4 text-sm font-bold text-slate-700 hover:bg-slate-50">
              Cancel
            </button>
            <button
              type="button"
              onClick={save}
              disabled={saving || !form}
              className="min-h-[40px] cursor-pointer rounded-xl bg-indigo-600 px-5 text-sm font-bold text-white shadow-md shadow-indigo-600/20 hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {saving ? "Saving…" : "Save changes"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
