import { passwordStrength } from '@/lib/validation/signup';

/**
 * Field primitives shared by the individual and organization sign-up forms.
 *
 * Same props and behaviour as before - only the styling is polished:
 * sentence-case labels, taller inputs, brand focus ring, error icon.
 */

export interface FieldProps {
  id: string;
  label: string;
  type: string;
  value: string;
  placeholder: string;
  autoComplete: string;
  error?: string;
  helper?: string;
  required?: boolean;
  inputMode?: 'text' | 'numeric' | 'decimal' | 'email' | 'tel';
  maxLength?: number;
  /**
   * Static text shown INSIDE the control, before the value — used for the
   * `+91` country code on the mobile fields. It is decoration only: the
   * value never contains it, so `validateMobile` still sees ten digits.
   */
  prefix?: string;
  /** Adds the Show / Hide affordance — password fields only. */
  reveal?: { shown: boolean; onToggle: () => void };
  onChange: (value: string) => void;
  onBlur?: () => void;
}

export function Field({
  id,
  label,
  type,
  value,
  placeholder,
  autoComplete,
  error,
  helper,
  required,
  inputMode,
  maxLength,
  prefix,
  reveal,
  onChange,
  onBlur,
}: FieldProps) {
  const errorId = `${id}-error`;
  const helperId = `${id}-helper`;
  const describedBy = error ? errorId : helper ? helperId : undefined;

  const inputType = reveal ? (reveal.shown ? 'text' : 'password') : type;

  return (
    <div className="space-y-1.5">
      <label
        htmlFor={id}
        className="block text-sm font-semibold text-slate-700"
      >
        {label}
      </label>

      <div className="relative">
        {prefix ? (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-slate-500"
          >
            {prefix}
          </span>
        ) : null}

        <input
          id={id}
          name={id}
          type={inputType}
          value={value}
          placeholder={placeholder}
          autoComplete={autoComplete}
          required={required}
          aria-required={required ? true : undefined}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          inputMode={inputMode}
          maxLength={maxLength}
          onChange={(event) => onChange(event.target.value)}
          onBlur={onBlur}
          className={[
            'w-full rounded-xl border bg-slate-50/60 px-4 py-3 text-base text-slate-900 sm:text-sm',
            'shadow-sm transition-all duration-150 placeholder:text-slate-400',
            'focus:bg-white focus:outline-none focus:ring-4',
            // The `+91` span sits over the control, so this side needs the
            // room to keep the typed digits clear of it. `pl` outranks `px`
            // in the generated stylesheet, so the two do not fight.
            prefix ? 'pl-12' : '',
            reveal ? 'pr-16' : '',
            error
              ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/15'
              : 'border-slate-300 hover:border-slate-400 focus:border-brand-navy focus:ring-brand-orange/20',
          ]
            .filter(Boolean)
            .join(' ')}
        />

        {reveal ? (
          <button
            type="button"
            onClick={reveal.onToggle}
            aria-pressed={reveal.shown}
            aria-label={`${reveal.shown ? 'Hide' : 'Show'} ${label.toLowerCase()}`}
            className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md px-1.5 py-1 text-xs font-semibold text-slate-500 transition-colors hover:text-brand-navy focus:outline-none focus:ring-2 focus:ring-brand-orange"
          >
            {reveal.shown ? 'Hide' : 'Show'}
          </button>
        ) : null}
      </div>

      {error ? (
        <p
          id={errorId}
          className="flex items-center gap-1.5 text-xs font-medium text-rose-600"
        >
          <svg
            aria-hidden="true"
            className="h-3.5 w-3.5 shrink-0"
            viewBox="0 0 20 20"
            fill="currentColor"
          >
            <path
              fillRule="evenodd"
              clipRule="evenodd"
              d="M10 18a8 8 0 1 0 0-16 8 8 0 0 0 0 16zm0-11a.75.75 0 0 1 .75.75v3.5a.75.75 0 0 1-1.5 0v-3.5A.75.75 0 0 1 10 7zm0 7.5a1 1 0 1 0 0-2 1 1 0 0 0 0 2z"
            />
          </svg>
          <span>{error}</span>
        </p>
      ) : helper ? (
        <p id={helperId} className="text-xs leading-relaxed text-slate-500">
          {helper}
        </p>
      ) : null}
    </div>
  );
}

/**
 * The same label / control / error treatment as `Field`, for a dropdown.
 *
 * Lifted here rather than re-styled in the organisation form so the
 * `<select>` cannot drift from the `<input>`s around it - one visual
 * language across both sign-up tracks.
 *
 * `placeholder` is rendered as a disabled first option, which is how the
 * untouched initial state is expressed: an empty `<select>` would otherwise
 * post `''` and look like a valid choice of "none".
 */
export interface SelectOption {
  value: string;
  label: string;
}

export interface SelectFieldProps {
  id: string;
  label: string;
  value: string;
  options: readonly SelectOption[];
  /** The disabled first option, e.g. `Choose one`. */
  placeholder: string;
  error?: string;
  helper?: string;
  required?: boolean;
  onChange: (value: string) => void;
  onBlur?: () => void;
}

export function SelectField({
  id,
  label,
  value,
  options,
  placeholder,
  error,
  helper,
  required,
  onChange,
  onBlur,
}: SelectFieldProps) {
  const errorId = `${id}-error`;
  const helperId = `${id}-helper`;
  const describedBy = error ? errorId : helper ? helperId : undefined;

  return (
    <div className="space-y-1.5">
      <label
        htmlFor={id}
        className="text-xs font-semibold uppercase tracking-wide text-slate-500"
      >
        {label}
      </label>

      <div className="relative">
        <select
          id={id}
          name={id}
          value={value}
          required={required}
          aria-required={required ? true : undefined}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          onChange={(event) => onChange(event.target.value)}
          onBlur={onBlur}
          className={[
            'w-full appearance-none rounded-xl border bg-white px-3.5 py-2.5 text-base text-slate-900 sm:text-sm',
            'transition-colors',
            'focus:outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10',
            error
              ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/10'
              : 'border-slate-300 hover:border-slate-400',
          ]
            .filter(Boolean)
            .join(' ')}
        >
          <option value="" disabled>
            {placeholder}
          </option>

          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>

        {/* Chevron, so the control reads as a menu rather than a text box. */}
        <svg
          aria-hidden="true"
          viewBox="0 0 20 20"
          fill="currentColor"
          className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
        >
          <path
            fillRule="evenodd"
            d="M5.23 7.21a.75.75 0 0 1 1.06.02L10 11.06l3.71-3.83a.75.75 0 1 1 1.08 1.04l-4.25 4.39a.75.75 0 0 1-1.08 0L5.21 8.27a.75.75 0 0 1 .02-1.06Z"
            clipRule="evenodd"
          />
        </svg>
      </div>

      {error ? (
        <p id={errorId} className="text-xs font-medium text-rose-600">
          {error}
        </p>
      ) : helper ? (
        <p id={helperId} className="text-xs leading-relaxed text-slate-500">
          {helper}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Live feedback for AC-01.1's "strong password" rule. Decorative: the
 * requirements are announced through the field's helper / error text.
 */
export function StrengthMeter({ password }: { password: string }) {
  const { checks, score, level, label } = passwordStrength(password);

  const METER_TONES = [
    'bg-rose-500',
    'bg-rose-500',
    'bg-amber-500',
    'bg-brand-navy',
    'bg-emerald-500',
  ];
  const LABEL_TONES = [
    'text-rose-600',
    'text-rose-600',
    'text-amber-600',
    'text-brand-navy',
    'text-emerald-600',
  ];

  const rules = [
    { key: 'length', label: '8+ characters', ok: checks.length },
    { key: 'lower', label: 'a-z', ok: checks.lower },
    { key: 'upper', label: 'A-Z', ok: checks.upper },
    { key: 'digit', label: '0-9', ok: checks.digit },
    { key: 'special', label: '!@#', ok: checks.special },
  ];

  return (
    <div className="space-y-2 pt-1" aria-hidden="true">
      <div className="flex gap-1.5">
        {rules.map((rule, index) => (
          <span
            key={rule.key}
            className={`h-1.5 flex-1 rounded-full transition-colors duration-300 ${
              index < score ? METER_TONES[level] : 'bg-slate-200'
            }`}
          />
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <p className={`text-xs font-semibold ${LABEL_TONES[level]}`}>
          Password strength: {label}
        </p>

        <ul className="flex flex-wrap gap-x-3 gap-y-1 text-xs font-medium">
          {rules.map((rule) => (
            <li
              key={rule.key}
              className={`flex items-center gap-1 transition-colors ${
                rule.ok ? 'text-emerald-600' : 'text-slate-400'
              }`}
            >
              <span>{rule.ok ? '✓' : '○'}</span>
              {rule.label}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** Spinner shown on buttons while submitting. */
export function Spinner() {
  return (
    <svg
      aria-hidden="true"
      className="h-4 w-4 animate-spin"
      viewBox="0 0 24 24"
      fill="none"
    >
      <circle
        className="opacity-25"
        cx="12"
        cy="12"
        r="10"
        stroke="currentColor"
        strokeWidth="4"
      />
      <path
        className="opacity-75"
        d="M4 12a8 8 0 0 1 8-8V4a8 8 0 0 0-8 8z"
        fill="currentColor"
      />
    </svg>
  );
}