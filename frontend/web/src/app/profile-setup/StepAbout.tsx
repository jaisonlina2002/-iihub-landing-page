"use client";

import { latestDateOfBirth } from "@/shared/utils/age";
import type { RefObject } from "react";
import type { StoredResume } from "@/features/profile/api/profileSetup";
import ResumeUpload, { type ResumeOutcome } from "./ResumeUpload";
import {
  PERSONAS,
  PERSONA_ICONS,
  type FormErrors,
  type PatchForm,
  type ProfileForm,
} from "./constants";
import { FieldError, inputClass, labelClass, sectionCard } from "./ui";

export type UsernameStatus = "idle" | "checking" | "available" | "taken";

interface StepAboutProps {
  form: ProfileForm;
  patch: PatchForm;
  errors: FormErrors;
  clearError: (key: string) => void;
  usernameStatus: UsernameStatus;
  initials: string;
  avatar: {
    inputRef: RefObject<HTMLInputElement | null>;
    busy: boolean;
    error: string | null;
    choose: (file: File | undefined) => void;
    remove: () => void;
  };
  onResume: (file: File, options: { onUploaded: () => void }) => Promise<ResumeOutcome>;
  storedResume: StoredResume | null;
  onRemoveResume: () => Promise<void>;
}

/** Step 1: resume shortcut, photo, username, location, intro and personas. */
export default function StepAbout({
  form,
  patch,
  errors,
  clearError,
  usernameStatus,
  initials,
  avatar,
  onResume,
  storedResume,
  onRemoveResume,
}: StepAboutProps) {
  const words = form.about.trim() === "" ? 0 : form.about.trim().split(/\s+/).length;

  function togglePersona(persona: string) {
    patch({
      personas: form.personas.includes(persona)
        ? form.personas.filter((item) => item !== persona)
        : [...form.personas, persona],
    });
  }

  return (
    <div className="space-y-4">
      {/* The fastest way through: one upload can fill most of the profile. */}
      <ResumeUpload
        onFile={onResume}
        stored={storedResume}
        onRemove={onRemoveResume}
      />

      <div className={`flex items-center gap-4 ${sectionCard} p-3`}>
        <span
          role="img"
          aria-label="Your profile picture"
          className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-brand-navy to-[#0b52bd] text-lg font-bold text-white shadow-md shadow-brand-navy/30 ring-4 ring-white"
        >
          {form.avatarUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={form.avatarUrl} alt="" className="h-full w-full object-cover" />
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
              onClick={() => avatar.inputRef.current?.click()}
              disabled={avatar.busy}
              className="rounded-lg bg-brand-navy px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-brand-ink focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-orange/40 disabled:opacity-60"
            >
              {avatar.busy ? "Preparing…" : form.avatarUrl ? "Change photo" : "Upload photo"}
            </button>
            {form.avatarUrl && !avatar.busy ? (
              <button
                type="button"
                onClick={avatar.remove}
                className="rounded-lg px-3 py-1.5 text-xs font-semibold text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange"
              >
                Remove
              </button>
            ) : null}
          </div>
          {avatar.error ? (
            <p role="alert" className="mt-1.5 text-xs font-medium text-rose-600">
              {avatar.error}
            </p>
          ) : null}
        </div>

        <input
          ref={avatar.inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="sr-only"
          tabIndex={-1}
          aria-label="Upload a profile photo"
          onChange={(event) => avatar.choose(event.target.files?.[0])}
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
              value={form.username}
              onChange={(event) => {
                patch({ username: event.target.value.toLowerCase() });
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
              3–30 characters: a-z, 0-9, dot or underscore. Changeable once
              every 30 days.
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
              value={form.location}
              onChange={(event) => patch({ location: event.target.value })}
              placeholder="City, State"
              className={`${inputClass()} pl-10`}
            />
          </div>
        </div>
      </div>

      <div>
        <label htmlFor="dateOfBirth" className={labelClass}>
          Date of birth <span className="font-normal text-slate-500">(required, only you can see it)</span>
        </label>
        <input
          id="dateOfBirth"
          type="date"
          value={form.dateOfBirth}
          min="1900-01-01"
          max={latestDateOfBirth()}
          onChange={(event) => {
            patch({ dateOfBirth: event.target.value });
            clearError("dateOfBirth");
          }}
          aria-invalid={errors.dateOfBirth ? true : undefined}
          aria-describedby="dateOfBirth-help"
          className={inputClass(errors.dateOfBirth)}
        />
        {errors.dateOfBirth ? (
          <FieldError message={errors.dateOfBirth} />
        ) : (
          <p id="dateOfBirth-help" className="mt-1 text-xs text-slate-500">
            You must be at least 13 to use I2HUB. We use your date of birth only to protect your privacy as the law requires (people under 18 need a parent&apos;s consent). It is never shown to anyone.
          </p>
        )}
      </div>

      <div>
        <label htmlFor="about" className={labelClass}>
          About me
        </label>
        <textarea
          id="about"
          value={form.about}
          onChange={(event) => patch({ about: event.target.value })}
          maxLength={3000}
          rows={2}
          placeholder="Write a short introduction: who you are, what you work on, and what you want to connect about."
          className={`${inputClass()} h-auto min-h-[5.5rem] resize-none py-2.5`}
        />
        <p className="mt-1 text-right text-xs text-slate-500">
          {words} {words === 1 ? "word" : "words"} · {form.about.length}/3000
          characters
        </p>
      </div>

      <fieldset>
        <legend className={labelClass}>Personas</legend>
        <p className="mb-2 text-sm text-slate-500">
          Select one or more that describe you. They show on your profile.
        </p>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {PERSONAS.map((persona) => {
            const selected = form.personas.includes(persona);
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
                  className={`h-6 w-6 ${selected ? "text-brand-navy" : "text-slate-400"}`}
                  fill="currentColor"
                  aria-hidden="true"
                >
                  <path d={PERSONA_ICONS[persona]} />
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
  );
}
