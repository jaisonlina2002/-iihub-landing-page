/** Shared look of the profile setup fields. */

const baseInput =
  "h-11 w-full rounded-xl border bg-white px-3.5 text-sm text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 hover:border-slate-400 focus:ring-4";

export function inputClass(error?: string) {
  return `${baseInput} ${
    error
      ? "border-rose-400 focus:border-rose-500 focus:ring-rose-100"
      : "border-slate-300 focus:border-brand-navy focus:ring-brand-navy/10"
  }`;
}

export const labelClass = "mb-1.5 block text-[13px] font-semibold text-slate-700";

/** A soft grouped panel inside a step. */
export const sectionCard =
  "rounded-2xl border border-slate-100 bg-slate-50/60 p-4 max-sm:rounded-none max-sm:border-0 max-sm:border-b max-sm:bg-transparent max-sm:px-0 max-sm:shadow-none";

export function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p
      role="alert"
      className="mt-1.5 flex items-center gap-1 text-xs font-medium text-rose-600"
    >
      <svg
        viewBox="0 0 20 20"
        className="h-3.5 w-3.5 shrink-0"
        fill="currentColor"
        aria-hidden="true"
      >
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d="M10 18a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM9.25 6.5a.75.75 0 0 1 1.5 0v4a.75.75 0 0 1-1.5 0v-4zm.75 7.75a.9.9 0 1 0 0-1.8.9.9 0 0 0 0 1.8z"
        />
      </svg>
      {message}
    </p>
  );
}
