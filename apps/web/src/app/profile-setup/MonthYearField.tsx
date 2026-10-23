"use client";

import { MONTHS, type MonthYear } from "@/lib/profile/entries";
import { FieldError, inputClass, labelClass } from "./ui";

interface MonthYearFieldProps {
  id: string;
  label: string;
  value: MonthYear;
  onChange: (value: MonthYear) => void;
  error?: string;
  /** When set, the control is replaced by this text (for example "Present"). */
  lockedText?: string;
}

/**
 * A date as MMM-YYYY: a month dropdown (Jan to Dec) and a four-digit year.
 * Together they read like "Aug-2022". The month is optional, the year is what
 * counts, and a month alone is reported by the validation as a missing year.
 */
export default function MonthYearField({
  id,
  label,
  value,
  onChange,
  error,
  lockedText,
}: MonthYearFieldProps) {
  return (
    <div>
      <span id={`${id}-label`} className={labelClass}>
        {label}{" "}
        <span className="font-normal text-slate-500">(MMM-YYYY)</span>
      </span>

      {lockedText ? (
        <div
          aria-labelledby={`${id}-label`}
          className="flex h-11 items-center rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3.5 text-sm font-semibold text-slate-600"
        >
          {lockedText}
        </div>
      ) : (
        <div
          role="group"
          aria-labelledby={`${id}-label`}
          className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-2"
        >
          <select
            id={`${id}-month`}
            aria-label={`${label} month`}
            value={value.month}
            onChange={(event) =>
              onChange({ ...value, month: event.target.value })
            }
            className={inputClass(error)}
          >
            <option value="">MMM</option>
            {MONTHS.map((month, index) => (
              <option key={month} value={String(index + 1)}>
                {month}
              </option>
            ))}
          </select>

          <input
            id={`${id}-year`}
            aria-label={`${label} year`}
            aria-invalid={error ? true : undefined}
            inputMode="numeric"
            maxLength={4}
            placeholder="YYYY"
            value={value.year}
            onChange={(event) =>
              onChange({
                ...value,
                year: event.target.value.replace(/\D/g, "").slice(0, 4),
              })
            }
            className={inputClass(error)}
          />
        </div>
      )}

      <FieldError message={error} />
    </div>
  );
}
