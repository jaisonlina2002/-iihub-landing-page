"use client";

import { useMemo, useState } from "react";
import Select from "@/shared/ui/Select";
import {
  LANGUAGE_LEVELS,
  LANGUAGE_SUGGESTIONS,
  type FormErrors,
  type PatchForm,
  type ProfileForm,
} from "./constants";
import {
  ALL_FIELDS,
  SKILL_FIELD_OPTIONS,
  groupSkills,
  searchSkills,
} from "./skillCatalog";
import { FieldError, inputClass, labelClass, sectionCard } from "./ui";
import { canAddSkill, MAX_LANGUAGES, MAX_SKILLS } from "@shared/validation/profileSetup";

const LEVEL_OPTIONS = LANGUAGE_LEVELS.map((level) => ({ value: level, label: level }));
const MAX_CERTIFICATIONS = 20;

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
  const [skillField, setSkillField] = useState<string>(ALL_FIELDS);

  const skillQuery = skillInput.trim();
  const skillGroups = useMemo(
    () => groupSkills(searchSkills(skillQuery, skillField, form.skills)),
    [skillQuery, skillField, form.skills],
  );
  const atSkillLimit = form.skills.length >= MAX_SKILLS;

  function addSkill() {
    // Same rule as the server: trim, and collapse repeated spaces.
    const value = skillInput.trim().replace(/\s+/g, " ");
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
    // The text was only a search; clear it so the list opens up again.
    setSkillInput("");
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

  function updateCertification(
    index: number,
    field: "name" | "issuer" | "year" | "credentialUrl",
    value: string,
  ) {
    patch({
      certifications: form.certifications.map((entry, i) =>
        i === index ? { ...entry, [field]: value } : entry,
      ),
    });
  }

  function removeCertification(index: number) {
    patch({
      certifications: form.certifications.filter((_, i) => i !== index),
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
            placeholder="Search or type a skill"
            aria-invalid={!!errors.skills}
            className={inputClass(errors.skills)}
          />
          <button
            type="button"
            onClick={addSkill}
            disabled={atSkillLimit}
            className="rounded-xl bg-brand-navy px-5 text-sm font-semibold text-white transition hover:bg-brand-ink disabled:cursor-not-allowed disabled:opacity-50"
          >
            Add
          </button>
        </div>

        {errors.skills ? (
          <FieldError message={errors.skills} />
        ) : (
          <p className="mt-1 text-xs text-slate-500">
            Press Enter or click Add to use your own wording. Up to {MAX_SKILLS} (
            {form.skills.length}/{MAX_SKILLS}).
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

        <div className="mt-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Suggestions
              </p>
              <p className="mt-0.5 text-xs text-slate-500">
                Every field, from mechanical and chemical to design and management.
              </p>
            </div>
            <div className="w-full sm:w-72">
              <Select
                aria-label="Filter suggestions by field"
                value={skillField}
                onChange={setSkillField}
                options={SKILL_FIELD_OPTIONS}
              />
            </div>
          </div>

          <div
            role="group"
            aria-label="Skill suggestions"
            className="mt-2 max-h-60 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50/70 p-3"
          >
            {skillGroups.length === 0 ? (
              <p className="text-xs text-slate-500">
                {skillQuery
                  ? `No suggestion matches “${skillQuery}”. Click Add or press Enter to keep it as your own wording.`
                  : "Every suggestion is already in your list. Type your own skill and press Enter."}
              </p>
            ) : (
              <div className="space-y-3">
                {skillGroups.map((group) => (
                  <div key={group.domain}>
                    <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      {group.domain}
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {group.skills.map((name) => (
                        <button
                          key={name}
                          type="button"
                          onClick={() => addSuggestedSkill(name)}
                          disabled={atSkillLimit}
                          aria-label={`Add ${name}`}
                          className={`${suggestionChip} disabled:cursor-not-allowed disabled:opacity-50`}
                        >
                          + {name}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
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
              <Select
                aria-label={`Language level ${index + 1}`}
                value={language.level}
                onChange={(level) => updateLanguage(index, "level", level)}
                options={LEVEL_OPTIONS}
              />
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

      <section className={sectionCard}>
        <div className="mb-3 flex items-center justify-between">
          <p className="text-sm font-medium text-slate-700">Certifications</p>
          <button
            type="button"
            disabled={form.certifications.length >= MAX_CERTIFICATIONS}
            onClick={() =>
              patch({
                certifications: [
                  ...form.certifications,
                  { name: "", issuer: "", year: "", credentialUrl: "" },
                ],
              })
            }
            className="text-sm font-semibold text-orange-700 hover:text-orange-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            + Add certification
          </button>
        </div>

        {form.certifications.length === 0 ? (
          <p className="text-xs text-slate-500">
            Add a certification, or upload a resume that lists one.
          </p>
        ) : (
          <div className="space-y-3">
            {form.certifications.map((entry, index) => (
              <div
                key={`${entry.name}-${index}`}
                className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_1fr_7rem_1fr_auto]"
              >
                <input
                  aria-label={`Certification ${index + 1} name`}
                  value={entry.name}
                  onChange={(event) =>
                    updateCertification(index, "name", event.target.value)
                  }
                  placeholder="Certification name"
                  className={inputClass()}
                />
                <input
                  aria-label={`Certification ${index + 1} issuer`}
                  value={entry.issuer}
                  onChange={(event) =>
                    updateCertification(index, "issuer", event.target.value)
                  }
                  placeholder="Issuer"
                  className={inputClass()}
                />
                <input
                  aria-label={`Certification ${index + 1} year`}
                  value={entry.year}
                  onChange={(event) =>
                    updateCertification(index, "year", event.target.value)
                  }
                  placeholder="Year"
                  inputMode="numeric"
                  className={inputClass()}
                />
                <input
                  aria-label={`Certification ${index + 1} credential link`}
                  value={entry.credentialUrl}
                  onChange={(event) =>
                    updateCertification(index, "credentialUrl", event.target.value)
                  }
                  placeholder="https://..."
                  className={inputClass()}
                />
                <button
                  type="button"
                  onClick={() => removeCertification(index)}
                  aria-label={`Remove certification ${index + 1}`}
                  className="rounded-xl px-3 text-sm text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
        )}
        <p className="mt-2 text-xs text-slate-500">
          Up to {MAX_CERTIFICATIONS} certifications ({form.certifications.length}/{MAX_CERTIFICATIONS}).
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

    </div>
  );
}
