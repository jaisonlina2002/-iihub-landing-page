"use client";

import { Globe, Lock, SlidersHorizontal, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { FieldError, inputClass, sectionCard } from "@/app/profile-setup/ui";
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

const ICONS: Record<string, LucideIcon> = {
  Public: Globe,
  Private: Lock,
  Custom: SlidersHorizontal,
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
        <legend className="mb-2 text-[11px] font-bold uppercase tracking-[0.08em] text-[#565e74]">Who can see your profile</legend>
        <div className="grid gap-3 sm:grid-cols-3">
          {VISIBILITY_OPTIONS.map((option) => {
            const selected = values.visibility === option.value;
            const Icon = ICONS[option.value] ?? Globe;
            return (
              <label
                key={option.value}
                className={`flex cursor-pointer flex-col gap-2 rounded-2xl p-4 text-sm transition focus-within:ring-4 focus-within:ring-[#3525cd]/25 ${
                  selected ? "bg-[#eff4ff] ring-2 ring-[#3525cd]" : "bg-[#f6f8ff] ring-1 ring-[#e3e9fb] hover:bg-[#eff4ff]"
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
                  <span className="flex items-center gap-2">
                    <Icon className={`h-5 w-5 ${selected ? "text-[#3525cd]" : "text-[#565e74]"}`} strokeWidth={1.9} aria-hidden="true" />
                    <span className="font-bold text-[#0b1c30]">{option.value}</span>
                  </span>
                  <span
                    aria-hidden="true"
                    className={`flex h-[18px] w-[18px] items-center justify-center rounded-full border-2 ${selected ? "border-[#3525cd]" : "border-[#b8bfd6]"}`}
                  >
                    {selected ? <span className="h-2 w-2 rounded-full bg-[#3525cd]" /> : null}
                  </span>
                </span>
                <span className="block text-[13px] leading-5 text-[#565e74]">{option.hint}</span>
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

      <div className="flex items-start justify-between gap-4 rounded-2xl bg-[#eff4ff] px-4 py-3.5">
        <div>
          <p id="hide-contact-label" className="text-[15px] font-semibold text-[#0b1c30]">
            Hide my contact details
          </p>
          <p id="hide-contact-hint" className="mt-0.5 text-[13px] leading-5 text-[#565e74]">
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
            values.hideContactInfo ? "bg-[#3525cd]" : "bg-slate-300"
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

      <div className="flex items-start justify-between gap-4 rounded-2xl bg-[#eff4ff] px-4 py-3.5">
        <div>
          <p id="alert-matching-label" className="text-[15px] font-semibold text-[#0b1c30]">
            Let alerts and suggestions use my profile
          </p>
          <p id="alert-matching-hint" className="mt-0.5 text-[13px] leading-5 text-[#565e74]">
            People can set an alert such as &quot;posts from people at my school&quot;, and we suggest people you may know to others who share your school or organisation. When this is on, your public school, organisation, city and skills can be used for both. Turn it off and only what a post says can match an alert, and you are not suggested to anyone. It never applies while your profile is private or if you are under 18.
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={values.allowAlertMatching}
          aria-labelledby="alert-matching-label"
          aria-describedby="alert-matching-hint"
          onClick={() => onChange({ allowAlertMatching: !values.allowAlertMatching })}
          className={`relative mt-0.5 h-6 w-11 shrink-0 cursor-pointer rounded-full transition-colors focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-orange/40 ${
            values.allowAlertMatching ? "bg-[#3525cd]" : "bg-slate-300"
          }`}
        >
          <span
            aria-hidden="true"
            className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform duration-200 ${
              values.allowAlertMatching ? "translate-x-5" : ""
            }`}
          />
        </button>
      </div>
    </div>
  );
}
