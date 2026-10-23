"use client";

import { useState } from "react";
import {
  LANGUAGE_LEVELS,
  LANGUAGE_SUGGESTIONS,
  SKILL_SUGGESTIONS,
  VISIBILITY_OPTIONS,
  type FormErrors,
  type PatchForm,
  type ProfileForm,
} from "./constants";
import { FieldError, inputClass, labelClass, sectionCard } from "./ui";
import { canAddSkill, MAX_LANGUAGES, MAX_SKILLS } from "@/lib/validation/profileSetup";

interface StepSkillsProps {
  form: ProfileForm;
  patch: PatchForm;
  errors: FormErrors;
  clearError: (key: string) => void;
  setError: (key: string, message: string) => void;
}

const suggestionChip =
  "rounded-full border border-dashed border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-600 transition hover:border-brand-navy hover:bg-brand-mist hover:text-brand-navy focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange";

/** Step 3: key skills, languages, links and who can see the profile. */
export default function StepSkills({
  form,
  patch,
  errors,
  clearError,
  setError,
}: StepSkillsProps) {
  const [skillInput, setSkillInput] = useState("");

  function addSkill() {
    const value = skillInput.trim();
    if (!value) return;

    const check = canAddSkill(form.skills, value);
    if (!check.ok) {
      setError(
        "skills",
        check.reason === "limit"
          ? `You can add up to ${MAX_SKILLS} skills.`
          : "You have already added this skill.",
      );
      return;
    }

    patch({ skills: [...form.skills, value] });
    setSkillInput("");
    clearError("skills");
  }

  function addSuggestedSkill(name: string) {
    if (!canAddSkill(form.skills, name).ok) return;
    patch({ skills: [...form.skills, name] });
    clearError("skills");
  }

  function updateLanguage(index: number, field: "name" | "level", value: string) {
    patch({
      languages: form.languages.map((language, i) =>
        i === index ? { ...language, [field]: value } : language,
      ),
    });
  }

  function removeLanguage(index: number) {
    patch({
      languages:
        form.languages.length === 1
          ? [{ name: "", level: "Conversational" }]
          : form.languages.filter((_, i) => i !== index),
    });
  }

  // Fills an empty row if there is one, otherwise adds a row.
  function addSuggestedLanguage(name: string) {
    if (form.languages.some((l) => l.name.toLowerCase() === name.toLowerCase())) {
      return;
    }
    const emptyIndex = form.languages.findIndex((l) => l.name.trim() === "");
    if (emptyIndex !== -1) {
      updateLanguage(emptyIndex, "name", name);
      return;
    }
    if (form.languages.length >= MAX_LANGUAGES) return;
    patch({
      languages: [...form.languages, { name, level: "Conversational" }],
    });
  }

  return (
    <div className="space-y-5">
      <section className={sectionCard}>
        <label htmlFor="skillInput" className={labelClass}>
          Key skills
        </label>

        <div className="flex gap-2">
          <input
            id="skillInput"
            value={skillInput}
            onChange={(event) => {
              setSkillInput(event.target.value);
              clearError("skills");
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                addSkill();
              }
            }}
            placeholder="Add a skill"
            aria-invalid={!!errors.skills}
            className={inputClass(errors.skills)}
          />
          <button
            type="button"
            onClick={addSkill}
            disabled={form.skills.length >= MAX_SKILLS}
            className="rounded-xl bg-brand-navy px-5 text-sm font-semibold text-white transition hover:bg-brand-ink disabled:cursor-not-allowed disabled:opacity-50"
          >
            Add
          </button>
        </div>

        {errors.skills ? (
          <FieldError message={errors.skills} />
        ) : (
          <p className="mt-1 text-xs text-slate-500">
            Press Enter or click Add. Up to {MAX_SKILLS} ({form.skills.length}/
            {MAX_SKILLS}).
          </p>
        )}

        {form.skills.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">
            {form.skills.map((skill) => (
              <span
                key={skill}
                className="flex items-center gap-2 rounded-full bg-brand-mist px-3 py-1.5 text-sm font-medium text-brand-navy"
              >
                {skill}
                <button
                  type="button"
                  onClick={() =>
                    patch({ skills: form.skills.filter((item) => item !== skill) })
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
            {SKILL_SUGGESTIONS.filter(
              (name) => !form.skills.some((s) => s.toLowerCase() === name.toLowerCase()),
            )
              .slice(0, 6)
              .map((name) => (
                <button
                  key={name}
                  type="button"
                  onClick={() => addSuggestedSkill(name)}
                  className={suggestionChip}
                >
                  + {name}
                </button>
              ))}
          </div>
        </div>
      </section>

      <section className={sectionCard}>
        <div className="mb-3 flex items-center justify-between">
          <p className="text-sm font-medium text-slate-700">Languages</p>
          <button
            type="button"
            disabled={form.languages.length >= MAX_LANGUAGES}
            onClick={() =>
              patch({
                languages: [...form.languages, { name: "", level: "Conversational" }],
              })
            }
            className="text-sm font-semibold text-orange-700 hover:text-orange-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            + Add language
          </button>
        </div>

        <div className="space-y-3">
          {form.languages.map((language, index) => (
            <div key={index} className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_1fr_auto]">
              <input
                aria-label={`Language ${index + 1}`}
                value={language.name}
                onChange={(event) => updateLanguage(index, "name", event.target.value)}
                placeholder="Language name"
                className={inputClass()}
              />
              <select
                aria-label={`Language level ${index + 1}`}
                value={language.level}
                onChange={(event) => updateLanguage(index, "level", event.target.value)}
                className={inputClass()}
              >
                {LANGUAGE_LEVELS.map((level) => (
                  <option key={level}>{level}</option>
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
          {LANGUAGE_SUGGESTIONS.filter(
            (name) =>
              !form.languages.some((l) => l.name.toLowerCase() === name.toLowerCase()),
          )
            .slice(0, 6)
            .map((name) => (
              <button
                key={name}
                type="button"
                onClick={() => addSuggestedLanguage(name)}
                className={suggestionChip}
              >
                + {name}
              </button>
            ))}
        </div>
        <p className="mt-2 text-xs text-slate-500">
          Add up to {MAX_LANGUAGES} languages ({form.languages.length}/{MAX_LANGUAGES}).
        </p>
      </section>

      <section className={`space-y-3 ${sectionCard}`}>
        <div>
          <label htmlFor="linkedin" className={labelClass}>
            LinkedIn <span className="font-normal text-slate-500">(optional)</span>
          </label>
          <input
            id="linkedin"
            type="url"
            value={form.linkedin}
            onChange={(event) => {
              patch({ linkedin: event.target.value });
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
            value={form.portfolio}
            onChange={(event) => {
              patch({ portfolio: event.target.value });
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
          {VISIBILITY_OPTIONS.map((option) => (
            <label
              key={option.value}
              className={`flex cursor-pointer items-start gap-2.5 rounded-xl border-2 p-3 text-sm transition focus-within:ring-4 focus-within:ring-brand-orange/40 ${
                form.visibility === option.value
                  ? "border-brand-navy bg-brand-mist"
                  : "border-slate-200 hover:bg-slate-50"
              }`}
            >
              <input
                type="radio"
                name="visibility"
                value={option.value}
                checked={form.visibility === option.value}
                onChange={(event) => patch({ visibility: event.target.value })}
                className="mt-0.5 accent-brand-navy"
              />
              <span>
                <span className="block font-semibold text-slate-900">{option.value}</span>
                <span className="block text-xs text-slate-500">{option.hint}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
    </div>
  );
}
