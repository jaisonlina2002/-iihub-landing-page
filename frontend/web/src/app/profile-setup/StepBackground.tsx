"use client";

import Select from "@/shared/ui/Select";
import {
  EDUCATION_LEVELS,
  emptyEducation,
  emptyExperience,
  emptyExperienceProject,
  type EducationFields,
  type ExperienceFields,
  type ExperienceProject,
} from "@/features/profile/entries";
import {
  MAX_ENTRIES,
  type FormErrors,
  type PatchForm,
  type ProfileForm,
} from "./constants";
import MonthYearField from "./MonthYearField";
import PagePicker from "@/features/profile/components/PagePicker";
import { FieldError, inputClass, labelClass } from "./ui";

interface StepBackgroundProps {
  form: ProfileForm;
  /** Show only one of the two lists (the profile editor edits them one at a time). */
  only?: "education" | "experience";
  /** Show the "Education" / "Work" headings. The full-profile editor draws its own, so it passes false. */
  heading?: boolean;
  patch: PatchForm;
  errors: FormErrors;
  clearError: (key: string) => void;
}

const LEVEL_OPTIONS = [
  { value: "", label: "Select level" },
  ...EDUCATION_LEVELS.map((level) => ({ value: level, label: level })),
];

const entryCard =
  "space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm max-sm:rounded-none max-sm:border-0 max-sm:border-b max-sm:bg-transparent max-sm:px-0 max-sm:shadow-none";

function AddButton({
  label,
  disabled,
  onClick,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-300 px-4 py-3 text-sm font-semibold text-slate-600 transition hover:border-brand-navy hover:bg-brand-mist hover:text-brand-navy focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-orange/40 disabled:cursor-not-allowed disabled:opacity-50"
    >
      <svg viewBox="0 0 20 20" className="h-4 w-4" fill="currentColor" aria-hidden="true">
        <path d="M10 3a1 1 0 0 1 1 1v5h5a1 1 0 1 1 0 2h-5v5a1 1 0 1 1-2 0v-5H4a1 1 0 1 1 0-2h5V4a1 1 0 0 1 1-1z" />
      </svg>
      {label}
    </button>
  );
}

function EntryHeader({
  title,
  onRemove,
}: {
  title: string;
  onRemove: () => void;
}) {
  return (
    <div className="flex items-center justify-between">
      <p className="font-heading text-sm font-bold text-slate-900">{title}</p>
      <button
        type="button"
        onClick={onRemove}
        className="rounded-lg px-2.5 py-1 text-xs font-semibold text-slate-500 transition hover:bg-rose-50 hover:text-rose-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange"
      >
        Remove
      </button>
    </div>
  );
}

/**
 * Step 2: any number of education entries and any number of jobs. Both
 * sections are always shown; nothing depends on which personas were picked.
 */
export default function StepBackground({
  form,
  only,
  heading = true,
  patch,
  errors,
  clearError,
}: StepBackgroundProps) {
  function updateEducation(index: number, change: Partial<EducationFields>) {
    patch({
      education: form.education.map((entry, i) =>
        i === index ? { ...entry, ...change } : entry,
      ),
    });
    for (const key of Object.keys(change)) clearError(`edu.${index}.${key}`);
    if ("start" in change || "end" in change || "current" in change) {
      clearError(`edu.${index}.start`);
      clearError(`edu.${index}.end`);
    }
  }

  function removeEducation(index: number) {
    const rest = form.education.filter((_, i) => i !== index);
    // The section always keeps one row to type into.
    patch({ education: rest.length > 0 ? rest : [emptyEducation()] });
  }

  function updateExperience(index: number, change: Partial<ExperienceFields>) {
    patch({
      experience: form.experience.map((entry, i) =>
        i === index ? { ...entry, ...change } : entry,
      ),
    });
    for (const key of Object.keys(change)) clearError(`exp.${index}.${key}`);
    if ("start" in change || "end" in change || "current" in change) {
      clearError(`exp.${index}.start`);
      clearError(`exp.${index}.end`);
    }
  }

  function removeExperience(index: number) {
    const rest = form.experience.filter((_, i) => i !== index);
    patch({ experience: rest.length > 0 ? rest : [emptyExperience()] });
  }

  /** The projects worked on at one organisation. */
  function updateProjects(index: number, projects: ExperienceProject[]) {
    updateExperience(index, { projects });
  }

  return (
    <div className="space-y-6">
      {/* ------------------------------------------------ education */}
      {only !== "experience" ? (
      <section aria-labelledby="education-heading" className="space-y-3">
        <h2
          id="education-heading"
          className={heading ? "font-heading text-base font-bold text-slate-900" : "sr-only"}
        >
          Education
        </h2>

        {form.education.map((entry, index) => {
          const key = (field: string) => `edu.${index}.${field}`;
          return (
            <div key={index} className={entryCard}>
              <EntryHeader
                title={`Education ${index + 1}`}
                onRemove={() => removeEducation(index)}
              />

              <div>
                <label htmlFor={`edu-${index}-institution`} className={labelClass}>
                  Institution
                </label>
                <PagePicker
                  id={`edu-${index}-institution`}
                  value={entry.institution}
                  page={entry.page}
                  kind="institution"
                  onChange={({ text, page }) =>
                    updateEducation(index, { institution: text, page })
                  }
                  placeholder="School, college or university"
                  invalid={!!errors[key("institution")]}
                  className={inputClass(errors[key("institution")])}
                />
                <FieldError message={errors[key("institution")]} />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor={`edu-${index}-level`} className={labelClass}>
                    Education level
                  </label>
                  <Select
                    id={`edu-${index}-level`}
                    value={entry.level}
                    onChange={(level) => updateEducation(index, { level })}
                    invalid={!!errors[key("level")]}
                    aria-invalid={!!errors[key("level")]}
                    placeholder="Select level"
                    options={LEVEL_OPTIONS}
                  />
                  <FieldError message={errors[key("level")]} />
                </div>

                <div>
                  <label htmlFor={`edu-${index}-degree`} className={labelClass}>
                    Degree or field
                  </label>
                  <input
                    id={`edu-${index}-degree`}
                    value={entry.degree}
                    onChange={(event) =>
                      updateEducation(index, { degree: event.target.value })
                    }
                    placeholder="Degree, course or field of study"
                    className={inputClass()}
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <MonthYearField
                  id={`edu-${index}-start`}
                  label="Start"
                  value={entry.start}
                  onChange={(start) => updateEducation(index, { start })}
                  error={errors[key("start")]}
                />
                <MonthYearField
                  id={`edu-${index}-end`}
                  label="End"
                  value={entry.end}
                  onChange={(end) => updateEducation(index, { end })}
                  error={errors[key("end")]}
                  lockedText={entry.current ? "Present" : undefined}
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2 sm:items-end">
                <div>
                  <label htmlFor={`edu-${index}-grade`} className={labelClass}>
                    Grade or marks{" "}
                    <span className="font-normal text-slate-500">(optional)</span>
                  </label>
                  <input
                    id={`edu-${index}-grade`}
                    value={entry.grade}
                    onChange={(event) =>
                      updateEducation(index, { grade: event.target.value })
                    }
                    placeholder="CGPA or percentage"
                    className={inputClass()}
                  />
                </div>

                <label className="flex h-11 cursor-pointer items-center gap-2 text-sm font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={entry.current}
                    onChange={(event) =>
                      updateEducation(index, {
                        current: event.target.checked,
                        end: event.target.checked ? { month: "", year: "" } : entry.end,
                      })
                    }
                    className="h-4 w-4 rounded border-slate-300 accent-brand-navy"
                  />
                  I am studying here now
                </label>
              </div>
            </div>
          );
        })}

        <AddButton
          label="Add another education"
          disabled={form.education.length >= MAX_ENTRIES}
          onClick={() =>
            patch({ education: [...form.education, emptyEducation()] })
          }
        />
      </section>

      ) : null}

      {/* ------------------------------------------------ work */}
      {only !== "education" ? (
      <section aria-labelledby="work-heading" className="space-y-3">
        <h2
          id="work-heading"
          className={heading ? "font-heading text-base font-bold text-slate-900" : "sr-only"}
        >
          Work experience
        </h2>

        {form.experience.map((entry, index) => {
          const key = (field: string) => `exp.${index}.${field}`;
          return (
            <div key={index} className={entryCard}>
              <EntryHeader
                title={`Experience ${index + 1}`}
                onRemove={() => removeExperience(index)}
              />

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor={`exp-${index}-title`} className={labelClass}>
                    Job title
                  </label>
                  <input
                    id={`exp-${index}-title`}
                    value={entry.jobTitle}
                    onChange={(event) =>
                      updateExperience(index, { jobTitle: event.target.value })
                    }
                    placeholder="Your job title"
                    aria-invalid={!!errors[key("jobTitle")]}
                    className={inputClass(errors[key("jobTitle")])}
                  />
                  <FieldError message={errors[key("jobTitle")]} />
                </div>

                <div>
                  <label htmlFor={`exp-${index}-org`} className={labelClass}>
                    Company or organisation
                  </label>
                  <PagePicker
                    id={`exp-${index}-org`}
                    value={entry.organisation}
                    page={entry.page}
                    onChange={({ text, page }) =>
                      updateExperience(index, { organisation: text, page })
                    }
                    placeholder="Where you work or worked"
                    invalid={!!errors[key("organisation")]}
                    className={inputClass(errors[key("organisation")])}
                  />
                  <FieldError message={errors[key("organisation")]} />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <MonthYearField
                  id={`exp-${index}-start`}
                  label="Start"
                  value={entry.start}
                  onChange={(start) => updateExperience(index, { start })}
                  error={errors[key("start")]}
                />
                <MonthYearField
                  id={`exp-${index}-end`}
                  label="End"
                  value={entry.end}
                  onChange={(end) => updateExperience(index, { end })}
                  error={errors[key("end")]}
                  lockedText={entry.current ? "Present" : undefined}
                />
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={entry.current}
                  onChange={(event) =>
                    updateExperience(index, {
                      current: event.target.checked,
                      end: event.target.checked ? { month: "", year: "" } : entry.end,
                    })
                  }
                  className="h-4 w-4 rounded border-slate-300 accent-brand-navy"
                />
                I currently work here
              </label>

              {/* Projects worked on at this organisation. */}
              <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/60 p-3">
                <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
                  Projects at {entry.organisation.trim() || "this organisation"}
                </p>
                {(entry.projects ?? []).map((project, pIndex) => {
                  const setProject = (change: Partial<ExperienceProject>) =>
                    updateProjects(
                      index,
                      (entry.projects ?? []).map((p, i) => (i === pIndex ? { ...p, ...change } : p)),
                    );
                  return (
                    <div key={pIndex} className="space-y-2 rounded-lg border border-slate-200 bg-white p-3">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-bold text-slate-700">Project {pIndex + 1}</p>
                        <button
                          type="button"
                          onClick={() =>
                            updateProjects(index, (entry.projects ?? []).filter((_, i) => i !== pIndex))
                          }
                          className="cursor-pointer text-xs font-bold text-rose-600 hover:text-rose-800"
                        >
                          Remove
                        </button>
                      </div>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <div>
                          <label htmlFor={`exp-${index}-proj-${pIndex}-name`} className={labelClass}>
                            Project name
                          </label>
                          <input
                            id={`exp-${index}-proj-${pIndex}-name`}
                            value={project.projectName}
                            onChange={(event) => setProject({ projectName: event.target.value })}
                            placeholder="e.g., Fleet telemetry dashboard"
                            className={inputClass()}
                          />
                        </div>
                        <div>
                          <label htmlFor={`exp-${index}-proj-${pIndex}-role`} className={labelClass}>
                            Your role
                          </label>
                          <input
                            id={`exp-${index}-proj-${pIndex}-role`}
                            value={project.projectRole}
                            onChange={(event) => setProject({ projectRole: event.target.value })}
                            placeholder="e.g., Lead firmware engineer"
                            className={inputClass()}
                          />
                        </div>
                      </div>
                      <div>
                        <label htmlFor={`exp-${index}-proj-${pIndex}-stack`} className={labelClass}>
                          Tech stack
                        </label>
                        <input
                          id={`exp-${index}-proj-${pIndex}-stack`}
                          value={project.techStack}
                          onChange={(event) => setProject({ techStack: event.target.value })}
                          placeholder="Comma separated: STM32, CAN bus, React"
                          className={inputClass()}
                        />
                      </div>
                      <div>
                        <label htmlFor={`exp-${index}-proj-${pIndex}-desc`} className={labelClass}>
                          What you built
                        </label>
                        <textarea
                          id={`exp-${index}-proj-${pIndex}-desc`}
                          value={project.projectDescription}
                          onChange={(event) => setProject({ projectDescription: event.target.value })}
                          rows={3}
                          placeholder="One or two lines on the project and your part in it"
                          className={inputClass()}
                        />
                      </div>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <div>
                          <label htmlFor={`exp-${index}-proj-${pIndex}-url`} className={labelClass}>
                            Project link (optional)
                          </label>
                          <input
                            id={`exp-${index}-proj-${pIndex}-url`}
                            type="url"
                            value={project.projectUrl}
                            onChange={(event) => setProject({ projectUrl: event.target.value })}
                            placeholder="https://…"
                            className={inputClass()}
                          />
                        </div>
                        <div>
                          <label htmlFor={`exp-${index}-proj-${pIndex}-github`} className={labelClass}>
                            GitHub link (optional)
                          </label>
                          <input
                            id={`exp-${index}-proj-${pIndex}-github`}
                            type="url"
                            value={project.githubUrl}
                            onChange={(event) => setProject({ githubUrl: event.target.value })}
                            placeholder="https://github.com/…"
                            className={inputClass()}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
                <AddButton
                  label="Add project"
                  disabled={(entry.projects ?? []).length >= MAX_ENTRIES}
                  onClick={() => updateProjects(index, [...(entry.projects ?? []), emptyExperienceProject()])}
                />
              </div>
            </div>
          );
        })}

        <AddButton
          label="Add another work experience"
          disabled={form.experience.length >= MAX_ENTRIES}
          onClick={() =>
            patch({ experience: [...form.experience, emptyExperience()] })
          }
        />
      </section>
      ) : null}
    </div>
  );
}
