"use client";

import type { Certification } from "@/features/profile/api/profileSetup";
import { emptyCertification } from "@/features/profile/certifications";
import { inputClass, labelClass } from "@/app/profile-setup/ui";
import { FieldError } from "@/app/profile-setup/ui";
import { isValidUrl } from "@shared/validation/profileSetup";

/**
 * The list of certifications in the profile editor: a name, who issued it, the
 * year and an optional link to verify it. Rows can be added and removed; a row
 * left blank is simply not saved.
 */

export const CERTIFICATIONS_MAX = 20;
const YEAR_MIN = 1950;
const YEAR_MAX = 2100;

/** Error messages by field, keyed "cert.<index>.<field>". */
export function validateCertifications(list: readonly Certification[]): Record<string, string> {
  const errors: Record<string, string> = {};
  list.forEach((c, i) => {
    const name = c.name.trim();
    const issuer = c.issuer.trim();
    const year = c.year.trim();
    const link = c.credentialUrl.trim();
    if (!name && !issuer && !year && !link) return; // a blank row is ignored
    if (!name) errors[`cert.${i}.name`] = "Enter the certification name.";
    if (!issuer) errors[`cert.${i}.issuer`] = "Enter who issued it.";
    if (year && (!/^\d{4}$/.test(year) || Number(year) < YEAR_MIN || Number(year) > YEAR_MAX)) {
      errors[`cert.${i}.year`] = `Enter a year between ${YEAR_MIN} and ${YEAR_MAX}.`;
    }
    if (link && !isValidUrl(link)) errors[`cert.${i}.credentialUrl`] = "Enter a valid link starting with https://";
  });
  return errors;
}

export default function CertificationsEditor({
  value,
  onChange,
  errors,
  clearError,
}: {
  value: Certification[];
  onChange: (next: Certification[]) => void;
  errors: Record<string, string>;
  clearError: (key: string) => void;
}) {
  const rows = value.length > 0 ? value : [emptyCertification()];

  const update = (index: number, change: Partial<Certification>) => {
    onChange(rows.map((row, i) => (i === index ? { ...row, ...change } : row)));
    for (const key of Object.keys(change)) clearError(`cert.${index}.${key}`);
  };
  const remove = (index: number) => {
    const rest = rows.filter((_, i) => i !== index);
    onChange(rest.length > 0 ? rest : [emptyCertification()]);
  };

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-600">Courses, licences and awards you have earned. They show on your profile and can go on your exported resume.</p>

      {rows.map((row, index) => {
        const key = (field: string) => `cert.${index}.${field}`;
        return (
          <div key={index} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <p className="text-sm font-bold text-slate-900">Certification {index + 1}</p>
              <button
                type="button"
                onClick={() => remove(index)}
                className="cursor-pointer rounded-lg px-2.5 py-1 text-xs font-semibold text-slate-500 transition hover:bg-rose-50 hover:text-rose-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600"
              >
                Remove
              </button>
            </div>

            <div>
              <label htmlFor={`cert-${index}-name`} className={labelClass}>Name</label>
              <input
                id={`cert-${index}-name`}
                value={row.name}
                onChange={(e) => update(index, { name: e.target.value })}
                maxLength={150}
                placeholder="e.g., AWS Certified Cloud Practitioner"
                aria-invalid={!!errors[key("name")]}
                className={inputClass(errors[key("name")])}
              />
              <FieldError message={errors[key("name")]} />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_8rem]">
              <div>
                <label htmlFor={`cert-${index}-issuer`} className={labelClass}>Issued by</label>
                <input
                  id={`cert-${index}-issuer`}
                  value={row.issuer}
                  onChange={(e) => update(index, { issuer: e.target.value })}
                  maxLength={150}
                  placeholder="e.g., Amazon Web Services"
                  aria-invalid={!!errors[key("issuer")]}
                  className={inputClass(errors[key("issuer")])}
                />
                <FieldError message={errors[key("issuer")]} />
              </div>
              <div>
                <label htmlFor={`cert-${index}-year`} className={labelClass}>Year <span className="font-normal text-slate-500">(optional)</span></label>
                <input
                  id={`cert-${index}-year`}
                  value={row.year}
                  onChange={(e) => update(index, { year: e.target.value.replace(/\D/g, "").slice(0, 4) })}
                  inputMode="numeric"
                  placeholder="2025"
                  aria-invalid={!!errors[key("year")]}
                  className={inputClass(errors[key("year")])}
                />
                <FieldError message={errors[key("year")]} />
              </div>
            </div>

            <div>
              <label htmlFor={`cert-${index}-link`} className={labelClass}>Credential link <span className="font-normal text-slate-500">(optional)</span></label>
              <input
                id={`cert-${index}-link`}
                value={row.credentialUrl}
                onChange={(e) => update(index, { credentialUrl: e.target.value })}
                maxLength={500}
                placeholder="https://"
                aria-invalid={!!errors[key("credentialUrl")]}
                className={inputClass(errors[key("credentialUrl")])}
              />
              <FieldError message={errors[key("credentialUrl")]} />
            </div>
          </div>
        );
      })}

      <button
        type="button"
        disabled={rows.length >= CERTIFICATIONS_MAX}
        onClick={() => onChange([...rows, emptyCertification()])}
        className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-300 px-4 py-3 text-sm font-semibold text-slate-600 transition hover:border-indigo-400 hover:bg-indigo-50 hover:text-indigo-700 focus:outline-none focus-visible:ring-4 focus-visible:ring-indigo-300 disabled:cursor-not-allowed disabled:opacity-50"
      >
        <svg viewBox="0 0 20 20" className="h-4 w-4" fill="currentColor" aria-hidden="true">
          <path d="M10 3a1 1 0 0 1 1 1v5h5a1 1 0 1 1 0 2h-5v5a1 1 0 1 1-2 0v-5H4a1 1 0 1 1 0-2h5V4a1 1 0 0 1 1-1z" />
        </svg>
        Add certification
      </button>
    </div>
  );
}
