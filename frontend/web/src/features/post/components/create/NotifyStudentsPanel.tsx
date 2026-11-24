"use client";

import { RELATIONSHIP_LABELS, RELATIONSHIP_TYPES, type RelationshipType } from "@/features/organization/api/associations";

export interface NotifyChoice {
  enabled: boolean;
  /** Empty = every confirmed association (the server's default). */
  types: RelationshipType[];
}

/** The publish body for a choice: absent when off, `{}` for everyone, else the chosen groups. */
export function notifyPayload(choice: NotifyChoice): { notifyStudents: { types?: string[] } } | undefined {
  if (!choice.enabled) return undefined;
  return { notifyStudents: choice.types.length > 0 ? { types: [...choice.types] } : {} };
}

/** "Everyone confirmed" or "Current student, Alumni". */
export function audienceSummary(types: readonly string[]): string {
  if (types.length === 0) return "Everyone confirmed with your institution";
  return types.map((t) => RELATIONSHIP_LABELS[t as RelationshipType] ?? "Other").join(", ");
}

/**
 * "Notify my students" (Institution Workspace step 4), institutions only. The
 * post itself stays public; this only decides who is told about it. Groups are
 * the association types; none picked means every confirmed association.
 */
export default function NotifyStudentsPanel({
  value,
  onChange,
  disabled = false,
}: {
  value: NotifyChoice;
  onChange: (next: NotifyChoice) => void;
  disabled?: boolean;
}) {
  const toggleType = (type: RelationshipType) => {
    const has = value.types.includes(type);
    onChange({ ...value, types: has ? value.types.filter((t) => t !== type) : [...value.types, type] });
  };

  return (
    <fieldset className="mb-3 rounded-xl border border-slate-200 bg-white px-3 py-2.5" disabled={disabled}>
      <legend className="sr-only">Notify my students</legend>
      <label className="flex cursor-pointer items-start gap-2 text-sm font-bold text-slate-800">
        <input
          type="checkbox"
          checked={value.enabled}
          onChange={(e) => onChange({ ...value, enabled: e.target.checked })}
          className="mt-0.5 h-4 w-4 shrink-0 accent-[#FF9933]"
        />
        <span>
          Notify my students
          <span className="block text-xs font-normal text-slate-500">
            Confirmed students get a notification and a banner the next time they open IIHub. Only people confirmed
            with your institution are told.
          </span>
        </span>
      </label>
      {value.enabled ? (
        <div className="mt-2 pl-6">
          <p id="notify-groups-label" className="text-[11px] font-bold uppercase text-slate-500">
            Groups (optional)
          </p>
          <div role="group" aria-labelledby="notify-groups-label" className="mt-1 flex flex-wrap gap-1.5">
            {RELATIONSHIP_TYPES.map((type) => {
              const on = value.types.includes(type);
              return (
                <button
                  key={type}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggleType(type)}
                  className={`min-h-[28px] cursor-pointer rounded-full border px-2.5 text-xs font-semibold focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-orange/40 ${
                    on ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-600 hover:text-slate-800"
                  }`}
                >
                  {RELATIONSHIP_LABELS[type]}
                </button>
              );
            })}
          </div>
          <p role="status" className="mt-1.5 text-xs text-slate-600">
            <span className="font-semibold">Will notify:</span> {audienceSummary(value.types)}
          </p>
        </div>
      ) : null}
    </fieldset>
  );
}
