"use client";

import { Icon } from "@/components/landing/icons";
import { iconForType } from "@/lib/posts/post-form";
import {
  isChoiceOptions,
  schemaFor,
  selectOptions,
  type DetailErrors,
  type FieldDef,
} from "@/lib/posts/post-schema";
import { postTypeLabel } from "@/lib/posts/types";

/**
 * The part of the create form that belongs to the chosen post type: a plain
 * heading and one line about the type, then that type's own fields. Nothing
 * here is the same for every type: the fields, which are required, and the
 * choice cards all come from the type's schema. There is no box around the
 * section; the fields sit on the form itself.
 */

const HEADING = "[font-family:var(--font-outfit),var(--font-inter),sans-serif]";

const labelCls = "block text-[13px] font-semibold text-[#0b1c30]";
const controlCls =
  "w-full rounded-xl border border-transparent bg-[#F8FAFC] px-3.5 py-2.5 text-sm text-[#0b1c30] outline-none transition-colors placeholder:text-[#777587] focus:border-[#4f46e5] focus:bg-white focus:ring-4 focus:ring-[#4f46e5]/15";
const invalidCls = "!border-rose-400 !bg-rose-50/50";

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
    return (
      <div
        role="radiogroup"
        aria-labelledby={`${id}-label`}
        aria-describedby={described}
        className="mt-1.5 grid grid-cols-1 gap-2.5 sm:grid-cols-3"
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
            <span className="flex h-full flex-col gap-1 rounded-xl border-2 border-[#E2E8F0] bg-white p-3.5 pr-9 transition-colors hover:border-[#c3c0ff] peer-checked:border-[#4f46e5] peer-checked:bg-[#eff4ff] peer-focus-visible:ring-4 peer-focus-visible:ring-[#4f46e5]/20 peer-checked:[&_[data-dot]]:border-[#4f46e5] peer-checked:[&_[data-dot]]:bg-[#4f46e5] peer-checked:[&_[data-dot]]:shadow-[inset_0_0_0_3px_#fff]">
              <span data-dot aria-hidden="true" className="absolute right-3 top-3 h-4 w-4 rounded-full border-2 border-[#c7c4d8] bg-white" />
              <span className="text-sm font-semibold text-[#0b1c30]">{option.label}</span>
              <span className="text-xs leading-4 text-[#565e74]">{option.note}</span>
            </span>
          </label>
        ))}
      </div>
    );
  }

  if (field.kind === "select") {
    return (
      <select {...common} value={value} onChange={(e) => onChange(e.target.value)} className={`mt-1.5 ${controlCls} ${invalid}`}>
        <option value="">Select…</option>
        {selectOptions(field).map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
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

  const inputType = field.kind === "number" ? "number" : field.kind === "date" ? "date" : field.kind === "url" ? "url" : "text";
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
        <span aria-hidden="true" className="pointer-events-none absolute left-3.5 top-[calc(0.375rem+0.625rem)] text-sm font-semibold text-[#565e74]">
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
}: {
  typeId: string;
  values: Readonly<Record<string, string>>;
  errors: DetailErrors;
  onChange: (key: string, value: string) => void;
}) {
  const schema = schemaFor(typeId);
  if (schema.fields.length === 0) return null;
  const typeName = postTypeLabel(typeId) ?? schema.schemaName;

  return (
    <section aria-label={`${schema.schemaName} details`} className="flex flex-col gap-4">
      <div className="flex items-start gap-3">
        <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#eff4ff] text-[#3525cd]">
          <Icon name={iconForType(typeId)} className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <h3 className={`${HEADING} text-base font-semibold leading-6 text-[#0b1c30]`}>{typeName} details</h3>
          <p className="text-[13px] leading-5 text-[#565e74]">{schema.blurb}</p>
        </div>
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-x-4 gap-y-4 border-t border-[#E2E8F0] pt-4 sm:grid-cols-2 [&>*]:min-w-0">
        {schema.fields.map((field) => {
          const id = `post-${typeId}-${field.key}`;
          const error = errors[field.key];
          const wide = field.wide || field.kind === "textarea" || field.kind === "choice";
          return (
            <div key={field.key} className={wide ? "sm:col-span-2" : undefined}>
              <div className="flex items-baseline gap-1">
                <label id={`${id}-label`} htmlFor={field.kind === "choice" ? undefined : id} className={labelCls}>
                  {field.label}
                </label>
                {field.required ? (
                  <span aria-hidden="true" className="text-xs font-bold text-rose-600">
                    *
                  </span>
                ) : (
                  <span className="text-[11px] font-normal text-[#777587]">Optional</span>
                )}
              </div>
              <FieldControl field={field} id={id} value={values[field.key] ?? ""} error={error} onChange={(value) => onChange(field.key, value)} />
              {error ? (
                <p id={`${id}-error`} role="alert" className="mt-1.5 text-xs font-medium text-rose-600">
                  {error}
                </p>
              ) : field.hint ? (
                <p id={`${id}-hint`} className="mt-1.5 text-xs text-[#565e74]">
                  {field.hint}
                </p>
              ) : null}
            </div>
          );
        })}
      </div>
    </section>
  );
}
