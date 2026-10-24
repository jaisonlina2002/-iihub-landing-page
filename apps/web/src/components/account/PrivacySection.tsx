"use client";

import { useState } from "react";
import { FieldError, inputClass, labelClass, sectionCard } from "@/app/profile-setup/ui";
import {
  AUDIENCE_OPTIONS,
  MAX_VISIBILITY_PEOPLE,
  USERNAME_PATTERN,
  VISIBILITY_OPTIONS,
  type PrivacyValues,
} from "@/lib/profile/privacy";

interface PrivacySectionProps {
  values: PrivacyValues;
  onChange: (partial: Partial<PrivacyValues>) => void;
  /** A message to show under the Custom choices, for example "choose someone". */
  error?: string | null;
}

const ICONS: Record<string, string> = {
  Public:
    "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm6.9 9h-3a15.7 15.7 0 0 0-1.2-5.2A8 8 0 0 1 18.9 11zM12 4c.8 1 1.9 3.2 2.3 7H9.7C10.1 7.2 11.2 5 12 4zM4.1 13h3a15.7 15.7 0 0 0 1.2 5.2A8 8 0 0 1 4.1 13zm3-2h-3a8 8 0 0 1 4.2-5.2A15.7 15.7 0 0 0 7.1 11zM12 20c-.8-1-1.9-3.2-2.3-7h4.6c-.4 3.8-1.5 6-2.3 7zm2.7-1.8a15.7 15.7 0 0 0 1.2-5.2h3a8 8 0 0 1-4.2 5.2z",
  Private:
    "M12 2a5 5 0 0 0-5 5v3H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-1V7a5 5 0 0 0-5-5zm-3 8V7a3 3 0 1 1 6 0v3H9z",
  Custom:
    "M4 6h9.2a3 3 0 0 1 5.6 0H20a1 1 0 1 1 0 2h-1.2a3 3 0 0 1-5.6 0H4a1 1 0 0 1 0-2zm13 1a1 1 0 1 0-2 0 1 1 0 0 0 2 0zM4 16h1.2a3 3 0 0 1 5.6 0H20a1 1 0 1 1 0 2h-9.2a3 3 0 0 1-5.6 0H4a1 1 0 1 1 0-2zm5 1a1 1 0 1 0-2 0 1 1 0 0 0 2 0z",
};

/**
 * Who can see the profile (Public, Private, or Custom with the groups and
 * people picked here) and whether contact details stay hidden. Used on the
 * account page.
 */
export default function PrivacySection({ values, onChange, error }: PrivacySectionProps) {
  const [personInput, setPersonInput] = useState("");
  const [personError, setPersonError] = useState<string | null>(null);

  function toggleAudience(group: string) {
    onChange({
      visibilityAudience: values.visibilityAudience.includes(group)
        ? values.visibilityAudience.filter((item) => item !== group)
        : [...values.visibilityAudience, group],
    });
  }

  function addPerson() {
    const value = personInput.trim().replace(/^@/, "").toLowerCase();
    if (!value) return;
    if (!USERNAME_PATTERN.test(value)) {
      setPersonError("Enter a username: 3-30 characters, a-z, 0-9, dot or underscore.");
      return;
    }
    if (values.visibilityPeople.includes(value)) {
      setPersonError("You have already added this person.");
      return;
    }
    if (values.visibilityPeople.length >= MAX_VISIBILITY_PEOPLE) {
      setPersonError(`You can share with up to ${MAX_VISIBILITY_PEOPLE} people.`);
      return;
    }
    onChange({ visibilityPeople: [...values.visibilityPeople, value] });
    setPersonInput("");
    setPersonError(null);
  }

  return (
    <div className="space-y-5">
      <fieldset>
        <legend className={labelClass}>Who can see your profile</legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {VISIBILITY_OPTIONS.map((option) => {
            const selected = values.visibility === option.value;
            return (
              <label
                key={option.value}
                className={`flex cursor-pointer flex-col gap-2 rounded-xl border-2 p-3.5 text-sm transition focus-within:ring-4 focus-within:ring-brand-orange/40 ${
                  selected
                    ? "border-brand-navy bg-brand-mist"
                    : "border-slate-200 hover:border-slate-300 hover:bg-slate-50"
                }`}
              >
                <input
                  type="radio"
                  name="visibility"
                  value={option.value}
                  checked={selected}
                  onChange={() => onChange({ visibility: option.value })}
                  className="sr-only"
                />
                <span className="flex items-center justify-between">
                  <svg
                    viewBox="0 0 24 24"
                    className={`h-5 w-5 ${selected ? "text-brand-navy" : "text-slate-400"}`}
                    fill="currentColor"
                    aria-hidden="true"
                  >
                    <path d={ICONS[option.value]} />
                  </svg>
                  <span
                    aria-hidden="true"
                    className={`flex h-4 w-4 items-center justify-center rounded-full border-2 ${
                      selected ? "border-brand-navy" : "border-slate-300"
                    }`}
                  >
                    {selected ? <span className="h-2 w-2 rounded-full bg-brand-navy" /> : null}
                  </span>
                </span>
                <span>
                  <span className="block font-semibold text-slate-900">{option.value}</span>
                  <span className="mt-0.5 block text-xs leading-5 text-slate-500">{option.hint}</span>
                </span>
              </label>
            );
          })}
        </div>

        {values.visibility === "Custom" ? (
          <div className={`mt-3 space-y-4 ${sectionCard}`}>
            <div>
              <p className="text-[13px] font-semibold text-slate-700">Share with</p>
              <div className="mt-2 grid gap-2 sm:grid-cols-3">
                {AUDIENCE_OPTIONS.map((group) => {
                  const checked = values.visibilityAudience.includes(group.value);
                  return (
                    <label
                      key={group.value}
                      className={`flex cursor-pointer items-start gap-2.5 rounded-xl border bg-white p-3 text-sm transition focus-within:ring-4 focus-within:ring-brand-orange/40 ${
                        checked ? "border-brand-navy" : "border-slate-200 hover:border-slate-300"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleAudience(group.value)}
                        className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-brand-navy"
                      />
                      <span>
                        <span className="block font-semibold text-slate-900">{group.value}</span>
                        <span className="block text-xs text-slate-500">{group.hint}</span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div>
              <label htmlFor="visibilityPerson" className="text-[13px] font-semibold text-slate-700">
                Specific people
              </label>
              <div className="mt-2 flex gap-2">
                <div className="relative flex-1">
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold text-slate-500"
                  >
                    @
                  </span>
                  <input
                    id="visibilityPerson"
                    value={personInput}
                    onChange={(event) => {
                      setPersonInput(event.target.value);
                      setPersonError(null);
                    }}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        addPerson();
                      }
                    }}
                    placeholder="their.username"
                    autoComplete="off"
                    aria-invalid={!!personError}
                    className={`${inputClass(personError ?? undefined)} pl-8`}
                  />
                </div>
                <button
                  type="button"
                  onClick={addPerson}
                  disabled={values.visibilityPeople.length >= MAX_VISIBILITY_PEOPLE}
                  className="rounded-xl bg-brand-navy px-5 text-sm font-semibold text-white transition hover:bg-brand-ink disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Add
                </button>
              </div>
              {personError ? (
                <FieldError message={personError} />
              ) : (
                <p className="mt-1 text-xs text-slate-500">
                  Add their username and press Enter. Up to {MAX_VISIBILITY_PEOPLE} (
                  {values.visibilityPeople.length}/{MAX_VISIBILITY_PEOPLE}).
                </p>
              )}

              {values.visibilityPeople.length > 0 ? (
                <ul className="mt-3 flex flex-wrap gap-2">
                  {values.visibilityPeople.map((person) => (
                    <li
                      key={person}
                      className="flex items-center gap-2 rounded-full bg-white px-3 py-1.5 text-sm font-medium text-brand-navy ring-1 ring-slate-200"
                    >
                      @{person}
                      <button
                        type="button"
                        onClick={() =>
                          onChange({
                            visibilityPeople: values.visibilityPeople.filter((item) => item !== person),
                          })
                        }
                        aria-label={`Remove @${person}`}
                        className="text-brand-navy/70 hover:text-brand-navy"
                      >
                        ×
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>

            <FieldError message={error ?? undefined} />
          </div>
        ) : null}
      </fieldset>

      <div className={`flex items-start justify-between gap-4 ${sectionCard}`}>
        <div>
          <p id="hide-contact-label" className="text-sm font-semibold text-slate-900">
            Hide my contact details
          </p>
          <p id="hide-contact-hint" className="mt-0.5 text-xs leading-5 text-slate-500">
            Keeps your email address and mobile number off your profile, whoever can see it.
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={values.hideContactInfo}
          aria-labelledby="hide-contact-label"
          aria-describedby="hide-contact-hint"
          onClick={() => onChange({ hideContactInfo: !values.hideContactInfo })}
          className={`relative mt-0.5 h-6 w-11 shrink-0 cursor-pointer rounded-full transition-colors focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-orange/40 ${
            values.hideContactInfo ? "bg-brand-navy" : "bg-slate-300"
          }`}
        >
          <span
            aria-hidden="true"
            className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform duration-200 ${
              values.hideContactInfo ? "translate-x-5" : ""
            }`}
          />
        </button>
      </div>
    </div>
  );
}
