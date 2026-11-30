"use client";

import type { ReactNode } from "react";

import { Icon } from "@/features/landing/icons";
import { iconForType } from "@/features/post/post-form";
import {
  isChoiceOptions,
  joinMulti,
  schemaFor,
  selectOptions,
  splitMulti,
  type DetailErrors,
  type FieldDef,
} from "@/features/post/post-schema";
import { postTypeLabel } from "@/features/post/types";
import { AvailabilityPicker, DateTimePicker, MapPicker } from "./PickerFields";
import TeamMembersField from "./TeamMembersField";

/**
 * The part of the create form that belongs to the chosen post type: a plain
 * heading and one line about the type, then that type's own fields. Nothing
 * here is the same for every type: the fields, which are required, and the
 * choice cards all come from the type's schema. There is no box around the
 * section; the fields sit on the form itself.
 */

const HEADING = "font-heading";

const labelCls = "block text-[13px] font-semibold text-ink";
const controlCls =
  "w-full rounded-xl border border-slate-300/80 bg-[#F8FAFC] px-3.5 py-2.5 text-sm text-ink outline-none transition-colors placeholder:text-muted focus:border-primary focus:bg-white focus:ring-4 focus:ring-primary/15";
const invalidCls = "!border-rose-400 !bg-rose-50/50";

/**
 * A select that takes several picks ("Looking for": Tech lead + Funding). The
 * dropdown adds one option at a time; each pick shows as a removable chip.
 * The value stays one string joined with ", ", like every other detail.
 */
function MultiSelect({
  field,
  id,
  value,
  invalid,
  describedBy,
  onChange,
}: {
  field: FieldDef;
  id: string;
  value: string;
  invalid: string;
  describedBy?: string;
  onChange: (value: string) => void;
}) {
  const options = selectOptions(field);
  const picked = splitMulti(value).filter((pick) => options.includes(pick));
  const left = options.filter((option) => !picked.includes(option));
  return (
    <div className="mt-1.5 space-y-2">
      {picked.length > 0 ? (
        <ul aria-label={`${field.label}: selected`} className="flex flex-wrap gap-1.5">
          {picked.map((pick) => (
            <li
              key={pick}
              className="inline-flex items-center gap-1 rounded-full border border-[#C7D2FE] bg-[#EEF2FF] py-1 pl-3 pr-1 text-xs font-semibold text-primary"
            >
              {pick}
              <button
                type="button"
                aria-label={`Remove ${pick}`}
                onClick={() => onChange(joinMulti(picked.filter((p) => p !== pick)))}
                className="flex h-5 w-5 cursor-pointer items-center justify-center rounded-full hover:bg-[#dfe6ff] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
              >
                <svg viewBox="0 0 24 24" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true">
                  <path d="M6 6l12 12M18 6 6 18" />
                </svg>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <select
        id={id}
        value=""
        disabled={left.length === 0}
        aria-invalid={invalid ? true : undefined}
        aria-required={field.required ? true : undefined}
        aria-describedby={describedBy}
        onChange={(e) => {
          if (e.target.value) onChange(joinMulti([...picked, e.target.value]));
        }}
        className={`${controlCls} ${invalid} disabled:cursor-not-allowed disabled:opacity-60`}
      >
        <option value="">{left.length === 0 ? "All options selected" : picked.length ? "Add another…" : "Select one or more…"}</option>
        {left.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    </div>
  );
}

function FieldControl({
  field,
  id,
  value,
  error,
  onChange,
}: {
  field: FieldDef;
  id: string;
  value: string;
  error?: string;
  onChange: (value: string) => void;
}) {
  const described = error ? `${id}-error` : field.hint ? `${id}-hint` : undefined;
  const common = {
    id,
    "aria-invalid": error ? true : undefined,
    "aria-required": field.required ? true : undefined,
    "aria-describedby": described,
  } as const;
  const invalid = error ? invalidCls : "";

  if (field.kind === "choice" && field.options && isChoiceOptions(field.options)) {
    const cols = field.options.length === 2 ? "sm:grid-cols-2" : "sm:grid-cols-3";
    return (
      <div
        role="radiogroup"
        aria-labelledby={`${id}-label`}
        aria-describedby={described}
        className={`mt-1.5 grid grid-cols-1 gap-2 ${cols}`}
      >
        {field.options.map((option) => (
          <label key={option.value} className="relative block cursor-pointer">
            <input
              type="radio"
              name={id}
              value={option.value}
              checked={value === option.value}
              onChange={() => onChange(option.value)}
              className="peer sr-only"
            />
            <span className="flex h-full flex-col gap-0.5 rounded-lg border border-[#E2E8F0] bg-white p-2 pr-6 transition-colors hover:border-[#c3c0ff] peer-checked:border-primary peer-checked:bg-primary-soft peer-focus-visible:ring-4 peer-focus-visible:ring-primary/20 peer-checked:[&_[data-dot]]:border-primary peer-checked:[&_[data-dot]]:bg-primary peer-checked:[&_[data-dot]]:shadow-[inset_0_0_0_2px_#fff]">
              <span data-dot aria-hidden="true" className="absolute right-2 top-2 h-3 w-3 rounded-full border border-[#c7c4d8] bg-white" />
              <span className="text-xs font-semibold text-ink">{option.label}</span>
              <span className="text-xs leading-3 text-muted">{option.note}</span>
            </span>
          </label>
        ))}
      </div>
    );
  }

  if (field.kind === "select" && field.multiple) {
    return <MultiSelect field={field} id={id} value={value} invalid={invalid} describedBy={described} onChange={onChange} />;
  }

  if (field.kind === "select") {
    const choiceOpts = field.options && isChoiceOptions(field.options) ? field.options : null;
    return (
      <select {...common} value={value} onChange={(e) => onChange(e.target.value)} className={`mt-1.5 ${controlCls} ${invalid}`}>
        <option value="">Select…</option>
        {choiceOpts
          ? choiceOpts.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))
          : selectOptions(field).map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
      </select>
    );
  }

  if (field.kind === "datetime" || field.kind === "availability" || field.kind === "map") {
    const Picker = field.kind === "datetime" ? DateTimePicker : field.kind === "availability" ? AvailabilityPicker : MapPicker;
    return (
      <Picker
        id={id}
        label={field.label}
        value={value}
        invalid={Boolean(error)}
        required={field.required}
        describedBy={described}
        onChange={onChange}
      />
    );
  }

  if (field.kind === "textarea") {
    return (
      <textarea
        {...common}
        rows={3}
        value={value}
        maxLength={1000}
        placeholder={field.placeholder}
        onChange={(e) => onChange(e.target.value)}
        className={`mt-1.5 resize-none ${controlCls} ${invalid}`}
      />
    );
  }

  // A "link or email" field is plain text: the browser's url type would flag an email.
  const inputType =
    field.kind === "number" ? "number" : field.kind === "date" ? "date" : field.kind === "url" && !field.acceptsEmail ? "url" : "text";
  const input = (
    <input
      {...common}
      type={inputType}
      value={value}
      min={field.kind === "number" ? field.min : undefined}
      inputMode={field.kind === "number" ? "numeric" : undefined}
      maxLength={field.kind === "text" || field.kind === "url" ? 300 : undefined}
      placeholder={field.placeholder}
      onChange={(e) => onChange(e.target.value)}
      className={`mt-1.5 ${controlCls} ${invalid} ${field.prefix && field.kind === "number" ? "pl-8" : ""}`}
    />
  );
  if (field.prefix && field.kind === "number") {
    return (
      <div className="relative">
        {input}
        <span aria-hidden="true" className="pointer-events-none absolute left-3.5 top-[calc(0.375rem+0.625rem)] text-sm font-semibold text-muted">
          {field.prefix}
        </span>
      </div>
    );
  }
  return input;
}

export default function TypeFields({
  typeId,
  values,
  errors,
  onChange,
  titleSlot,
  headerSlot,
  fields: fieldsProp,
}: {
  typeId: string;
  values: Readonly<Record<string, string>>;
  errors: DetailErrors;
  onChange: (key: string, value: string) => void;
  /** The post title, rendered as the first field of this section. */
  titleSlot?: ReactNode;
  /** A compact slot in the card header (the attachment picker). */
  headerSlot?: ReactNode;
  /** Which slice of the type's fields this slide shows; defaults to all. */
  fields?: readonly FieldDef[];
}) {
  const schema = schemaFor(typeId);
  const fields = fieldsProp ?? schema.fields;
  if (fields.length === 0 && !headerSlot && !titleSlot) return null;
  const typeName = postTypeLabel(typeId) ?? schema.schemaName;

  return (
    <section aria-label={`${schema.schemaName} details`} className="flex flex-col gap-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
            <Icon name={iconForType(typeId)} className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <h3 className={`${HEADING} text-base font-semibold leading-6 text-ink`}>{typeName}</h3>
            <p className="text-[13px] leading-5 text-muted">{schema.blurb}</p>
          </div>
        </div>
        {headerSlot ? <div className="shrink-0">{headerSlot}</div> : null}
      </div>

      {titleSlot ? <div className="border-t border-[#E2E8F0] pt-4">{titleSlot}</div> : null}

      {fields.length > 0 ? (
        <div className={`grid grid-cols-[minmax(0,1fr)] gap-x-4 gap-y-4 ${titleSlot ? "" : "border-t border-[#E2E8F0] pt-4"} sm:grid-cols-2 [&>*]:min-w-0`}>
          {fields.map((field, index) => {
            const id = `post-${typeId}-${field.key}`;
            const error = errors[field.key];
            const wide = field.wide || field.kind === "textarea" || field.kind === "choice";
            return (
              <div key={field.key} className={wide || field.section ? "contents" : undefined}>
                {field.section ? (
                  <h4 className={`text-xs font-bold uppercase tracking-wider text-muted sm:col-span-2 ${index > 0 ? "border-t border-[#E2E8F0] pt-3" : ""}`}>
                    {field.section}
                  </h4>
                ) : null}
                <div className={wide ? "sm:col-span-2" : undefined}>
                <div className="flex min-h-[20px] items-baseline justify-between gap-2">
                  <label id={`${id}-label`} htmlFor={field.kind === "choice" ? undefined : id} className={labelCls}>
                    {field.label}
                  </label>
                  {field.required ? (
                    <span aria-hidden="true" className="text-xs font-bold text-rose-600">
                      *
                    </span>
                  ) : (
                    <span className="text-[11px] font-medium text-muted">Optional</span>
                  )}
                </div>
                {field.personMode ? (
                  <TeamMembersField
                    field={field}
                    single={field.personMode === "single"}
                    id={id}
                    value={values[field.key] ?? ""}
                    error={error}
                    onChange={(value) => onChange(field.key, value)}
                  />
                ) : (
                  <FieldControl field={field} id={id} value={values[field.key] ?? ""} error={error} onChange={(value) => onChange(field.key, value)} />
                )}
                {error ? (
                  <p id={`${id}-error`} role="alert" className="mt-1.5 text-xs font-medium text-rose-600">
                    {error}
                  </p>
                ) : field.hint ? (
                  <p id={`${id}-hint`} className="mt-1.5 text-xs text-muted">
                    {field.hint}
                  </p>
                ) : null}
                </div>
              </div>
            );
          })}
        </div>
      ) : null}
    </section>
  );
}
