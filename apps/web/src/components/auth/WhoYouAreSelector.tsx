'use client';

import type { KeyboardEvent } from 'react';

/**
 * Organization types from the Master Development Document, section 7.1.2
 * ("Organization Types") - the document states the database supports exactly
 * these three, so the selector is constrained to the same values and no
 * "other" free-text option is offered.
 */
export const ORGANIZATION_TYPES = [
  {
    value: 'university',
    label: 'Institution',
    /** Sub-label shown under the chip. */
    note: 'Universities, colleges & research institutes',
    /** What the Master Document says this type unlocks. */
    detail: 'Departments, Student Directory and academic activity.',
  },
  {
    value: 'company_startup',
    label: 'Company / Startup',
    note: 'Product companies, agencies & ventures',
    detail: 'Jobs, company posts, startup ventures and events.',
  },
  {
    value: 'incubator',
    label: 'Incubator',
    note: 'Accelerators, TBI & ecosystem bodies',
    detail: 'Supports startups, innovation and entrepreneurship programmes.',
  },
] as const;

/** The three legal values, as a union. */
export type OrganizationType = (typeof ORGANIZATION_TYPES)[number]['value'];

export interface WhoYouAreSelectorProps {
  /** Currently selected organization type, or `''` before the first choice. */
  value: OrganizationType | '';
  /** Called with the newly selected type. */
  onChange: (value: OrganizationType) => void;
  /** Validation message rendered under the chips. */
  error?: string;
  /** Marks the group `aria-invalid` after a failed submit. */
  required?: boolean;
}

/**
 * The "WHO YOU ARE" header block at the top of the organization track.
 *
 * Rendered as a radio group rather than a `<select>`: three options fit on
 * one row, each one can show its supporting note, and the whole group is one
 * tab stop with arrow-key navigation - which is what a radio group already
 * gives us for free.
 */
export default function WhoYouAreSelector({
  value,
  onChange,
  error,
  required,
}: WhoYouAreSelectorProps) {
  const groupName = 'org-type';

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;

    event.preventDefault();
    const index = ORGANIZATION_TYPES.findIndex((type) => type.value === value);
    const delta = event.key === 'ArrowRight' ? 1 : -1;
    const next =
      (index + delta + ORGANIZATION_TYPES.length) % ORGANIZATION_TYPES.length;

    onChange(ORGANIZATION_TYPES[next].value);
    const input = document.getElementById(
      `org-type-${ORGANIZATION_TYPES[next].value}`
    );
    input?.focus();
  }

  return (
    <fieldset
      className="space-y-2.5"
      aria-invalid={error ? true : undefined}
      aria-describedby={error ? 'org-type-error' : undefined}
    >
      <legend className="text-xs font-semibold uppercase tracking-wide text-slate-500">
        Who you are
      </legend>

      <div
        role="radiogroup"
        aria-label="Organization type"
        className="grid gap-2 sm:grid-cols-3"
      >
        {ORGANIZATION_TYPES.map((type) => {
          const selected = type.value === value;

          return (
            <label
              key={type.value}
              htmlFor={`org-type-${type.value}`}
              className={[
                'cursor-pointer rounded-xl border px-3 py-2.5 text-center transition-colors',
                'focus-within:ring-2 focus-within:ring-indigo-500 focus-within:ring-offset-1',
                selected
                  ? 'border-indigo-500 bg-indigo-50 ring-1 ring-indigo-500'
                  : error
                    ? 'border-rose-300 bg-white hover:border-rose-400'
                    : 'border-slate-300 bg-white hover:border-slate-400',
              ].join(' ')}
            >
              <input
                id={`org-type-${type.value}`}
                name={groupName}
                type="radio"
                value={type.value}
                checked={selected}
                required={required}
                onChange={() => onChange(type.value)}
                onKeyDown={handleKeyDown}
                className="sr-only"
              />

              <span
                className={[
                  'block text-sm font-semibold',
                  selected ? 'text-indigo-700' : 'text-slate-800',
                ].join(' ')}
              >
                {type.label}
              </span>
              <span className="mt-0.5 block text-[11px] leading-tight text-slate-500">
                {type.note}
              </span>
            </label>
          );
        })}
      </div>

      {error ? (
        <p id="org-type-error" className="text-xs font-medium text-rose-600">
          {error}
        </p>
      ) : (
        <p className="text-xs leading-relaxed text-slate-500">
          {ORGANIZATION_TYPES.find((type) => type.value === value)?.detail ??
            'Pick the option that best describes your organization.'}
        </p>
      )}
    </fieldset>
  );
}
