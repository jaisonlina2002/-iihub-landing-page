"use client";

export type PostAudience = "public" | "institution";

const OPTIONS: { value: PostAudience; label: string; help: string }[] = [
  { value: "public", label: "Public", help: "Everyone on I2HUB can see it in the feed." },
  {
    value: "institution",
    label: "Institution-only",
    help: "Only your institution's admins and confirmed students can open it, its files and its comments.",
  },
];

/**
 * Who may read an institution's post (institutions only). The server enforces
 * it on every route; this only records the choice.
 */
export default function AudienceChoice({
  value,
  onChange,
  disabled = false,
}: {
  value: PostAudience;
  onChange: (next: PostAudience) => void;
  disabled?: boolean;
}) {
  return (
    <fieldset className="rounded-2xl border border-slate-200 bg-white p-4 shadow-card" disabled={disabled}>
      <legend className="px-1 text-[11px] font-bold uppercase text-slate-500">Visibility</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {OPTIONS.map((option) => {
          const selected = value === option.value;
          return (
            <label
              key={option.value}
              className={`flex cursor-pointer items-start gap-2 rounded-xl border px-3 py-2.5 text-sm focus-within:ring-4 focus-within:ring-brand-orange/40 ${
                selected ? "border-slate-900 bg-slate-50" : "border-slate-200 hover:bg-slate-50"
              }`}
            >
              <input
                type="radio"
                name="post-audience"
                value={option.value}
                checked={selected}
                onChange={() => onChange(option.value)}
                className="mt-1 h-4 w-4 shrink-0 accent-[#FF9933]"
              />
              <span>
                <span className="block font-bold text-slate-800">{option.label}</span>
                <span className="block text-xs text-slate-500">{option.help}</span>
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
