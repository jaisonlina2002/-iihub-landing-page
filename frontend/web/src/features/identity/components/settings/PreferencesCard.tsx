"use client";

import { CalendarClock, ChevronDown, Palette, RotateCcw } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";

import {
  DATE_STYLES,
  TEXT_SIZES,
  TIME_STYLES,
  TIME_ZONES,
  formatDateTime,
  resetPreferences,
  savePreferences,
  usePreferences,
  type Preferences,
} from "@/shared/utils/preferences";

import { SettingsCard, SoonBadge } from "./SettingsCard";

/**
 * Language, time zone and date format, and text size. They are saved in this
 * browser as soon as they are changed and apply across the site; they do not
 * follow the person to another device. English is the only language so far.
 *
 * Each block is its own disclosure, so the page stays short: the header line
 * carries the current choice ("Asia/Kolkata · Day Month Year · 12-hour") and
 * the fields open on demand. The open/close is a grid-row transition, and the
 * collapsed body is `inert` and `aria-hidden`, so nothing inside is reachable
 * by keyboard or a screen reader until it is opened.
 */

const control =
  "min-h-[44px] w-full cursor-pointer appearance-none rounded-xl border border-line bg-white pl-3 pr-9 text-[14px] font-semibold text-ink outline-none transition-colors hover:border-[#c3cff0] focus:border-primary focus:ring-4 focus:ring-indigo-100 disabled:cursor-not-allowed disabled:border-[#e4e9f7] disabled:bg-surface-muted disabled:text-[#777587]";

const fieldLabel = "text-[12px] font-bold uppercase tracking-[0.08em] text-[#4a5570]";

function Select<T extends string>({
  id,
  label,
  value,
  options,
  onChange,
  hint,
  badge,
  disabled,
}: {
  id: string;
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (next: T) => void;
  hint?: string;
  badge?: ReactNode;
  disabled?: boolean;
}) {
  return (
    <div className="min-w-0">
      <div className="flex min-h-[22px] items-center justify-between gap-2">
        <label htmlFor={id} className={fieldLabel}>
          {label}
        </label>
        {badge}
      </div>
      <div className="relative mt-1.5">
        <select
          id={id}
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value as T)}
          className={control}
        >
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <ChevronDown
          aria-hidden="true"
          className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#777587]"
          strokeWidth={2.2}
        />
      </div>
      {hint ? <p className="mt-1.5 text-[12px] leading-snug text-muted">{hint}</p> : null}
    </div>
  );
}

/**
 * One block of the card: a full-width toggle header (title + the current
 * choice) and a body that slides open. `grid-template-rows` from 0fr to 1fr
 * animates to the content's own height, so nothing needs a magic max-height.
 */
function Block({
  id,
  title,
  summary,
  open,
  onToggle,
  children,
}: {
  id: string;
  title: string;
  summary: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  const headingId = `${id}-title`;
  const bodyId = `${id}-body`;
  const bodyRef = useRef<HTMLDivElement>(null);

  // `inert` is set on the element rather than passed through JSX, because the
  // two React versions disagree about it: React 19 knows it as a boolean
  // attribute and warns about the empty string React 18 wants, while React 18
  // warns about the boolean React 19 wants and - worse - treats a false
  // boolean as the attribute being present, so an OPEN block would be inert.
  // Setting it here works the same on both, and neither version complains.
  // `aria-hidden` covers screen readers either way.
  useEffect(() => {
    const body = bodyRef.current;
    if (!body) return;
    if (open) body.removeAttribute("inert");
    else body.setAttribute("inert", "");
  }, [open]);

  return (
    <section aria-labelledby={headingId}>
      <h3 id={headingId} className="text-[15px] font-bold text-ink">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={onToggle}
          className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl py-2 text-left transition-colors hover:bg-[#f4f7ff] focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
        >
          <span className="min-w-0">
            <span className="block text-[15px] font-bold text-ink">{title}</span>
            <span className="mt-0.5 block truncate text-[12px] font-medium text-muted">{summary}</span>
          </span>
          <span
            aria-hidden="true"
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary transition-transform duration-300 ease-out motion-reduce:transition-none ${
              open ? "rotate-180" : ""
            }`}
          >
            <ChevronDown className="h-4 w-4" strokeWidth={2.2} />
          </span>
        </button>
      </h3>

      <div
        className="grid transition-[grid-template-rows,opacity] duration-300 ease-out motion-reduce:transition-none"
        // Inline, not utilities: if a hot reload serves the JS before the CSS,
        // the block still collapses to zero height instead of leaving a blank
        // gap of invisible fields.
        style={{ gridTemplateRows: open ? "1fr" : "0fr", opacity: open ? 1 : 0 }}
      >
        <div
          id={bodyId}
          ref={bodyRef}
          aria-hidden={!open}
          className="overflow-hidden"
        >
          <div className="pt-4">{children}</div>
        </div>
      </div>
    </section>
  );
}

/** The "Aa" beside a size, drawn at roughly that size so the choice reads at a glance. */
const SPECIMEN: Record<string, string> = { small: "0.8125rem", default: "1rem", large: "1.25rem" };

export default function PreferencesCard() {
  const preferences = usePreferences();
  const set = (partial: Partial<Preferences>) => savePreferences(partial);

  // A fixed sample captured after mounting: the same time formats identically on
  // every later change, and the server-rendered HTML never disagrees with the
  // browser's clock (which would be a hydration mismatch).
  const [sample, setSample] = useState<Date | null>(null);
  useEffect(() => setSample(new Date()), []);

  // Both blocks start closed: this is the longest card on the page and most
  // people set these once. The summaries above each toggle keep the state visible.
  const [regionOpen, setRegionOpen] = useState(false);
  const [textOpen, setTextOpen] = useState(false);

  const zone = TIME_ZONES.find((z) => z.value === preferences.timeZone)?.label ?? preferences.timeZone;
  const date = DATE_STYLES.find((d) => d.value === preferences.dateStyle)?.label ?? preferences.dateStyle;
  const time = TIME_STYLES.find((t) => t.value === preferences.timeStyle)?.label ?? preferences.timeStyle;
  const size = TEXT_SIZES.find((s) => s.value === preferences.textSize) ?? TEXT_SIZES[1];

  return (
    <SettingsCard
      id="preferences"
      Icon={Palette}
      tile="bg-[#e0f2fe] text-[#0369a1]"
      title="Preferences"
      text="How dates, times and text look. Saved in this browser as you change them."
      action={
        <button
          type="button"
          onClick={resetPreferences}
          className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-xl px-3 text-[13px] font-bold text-muted transition-colors hover:bg-primary-soft hover:text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
        >
          <RotateCcw className="h-3.5 w-3.5" strokeWidth={2.2} aria-hidden="true" /> Reset
        </button>
      }
    >
      <div className="space-y-4">
        {/* ---------------------------------------------- region, language, formats */}
        <Block
          id="preferences-region"
          title="Region & formats"
          summary={`${zone} · ${date} · ${time}`}
          open={regionOpen}
          onToggle={() => setRegionOpen((v) => !v)}
        >
          <div className="grid gap-x-4 gap-y-5 sm:grid-cols-2 lg:grid-cols-3">
            <div className="sm:col-span-2 lg:col-span-3">
              <Select
                id="preference-time-zone"
                label="Time zone"
                value={preferences.timeZone}
                options={TIME_ZONES}
                onChange={(next) => set({ timeZone: next })}
                hint={
                  preferences.timeZone === "auto"
                    ? "Automatic follows this device's own clock."
                    : `Every date is shown in ${zone}.`
                }
              />
            </div>

            <Select
              id="preference-language"
              label="Language"
              value="en-IN"
              options={[{ value: "en-IN", label: "English (India)" }]}
              onChange={() => undefined}
              disabled
              badge={<SoonBadge />}
              hint="More languages are on the way."
            />

            <Select
              id="preference-date-format"
              label="Date format"
              value={preferences.dateStyle}
              options={DATE_STYLES}
              onChange={(next) => set({ dateStyle: next })}
            />

            <Select
              id="preference-time-format"
              label="Time format"
              value={preferences.timeStyle}
              options={TIME_STYLES}
              onChange={(next) => set({ timeStyle: next })}
            />
          </div>

          {/* The one live preview: it answers "what will a date actually look like?" */}
          <div className="mt-4 flex items-start gap-3 rounded-2xl border border-line bg-[#f7f9ff] px-4 py-3.5">
            <span
              aria-hidden="true"
              className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-primary ring-1 ring-line"
            >
              <CalendarClock className="h-5 w-5" strokeWidth={1.8} />
            </span>
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#777587]">Preview</p>
              <p aria-label="Preview" className="mt-0.5 text-[15px] font-semibold leading-snug text-ink">
                Now: {sample ? formatDateTime(sample, preferences) : "—"}
              </p>
            </div>
          </div>
        </Block>

        <div aria-hidden="true" className="h-px bg-[#eef2fb]" />

        {/* ---------------------------------------------- text size */}
        <Block
          id="preferences-text"
          title="Text size"
          summary={`${size.label} · ${size.px}px text`}
          open={textOpen}
          onToggle={() => setTextOpen((v) => !v)}
        >
          <p className="mb-3 text-[13px] leading-snug text-muted">
            Makes everything on the site larger or smaller. Dark mode is not available yet.
          </p>

          <div role="group" aria-label="Text size" className="grid w-full grid-cols-3 gap-1 rounded-2xl bg-primary-soft p-1 sm:max-w-xs">
            {TEXT_SIZES.map((option) => {
              const on = preferences.textSize === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={on}
                  aria-label={option.label}
                  onClick={() => set({ textSize: option.value })}
                  className={`flex min-h-[48px] cursor-pointer flex-col items-center justify-center gap-0.5 rounded-xl px-3 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
                    on
                      ? "bg-white text-primary shadow-sm ring-1 ring-line"
                      : "text-muted hover:bg-white/60 hover:text-ink"
                  }`}
                >
                  <span aria-hidden="true" className="font-heading leading-none" style={{ fontSize: SPECIMEN[option.value] }}>
                    Aa
                  </span>
                  <span aria-hidden="true" className="text-[11px] font-bold uppercase tracking-[0.08em]">
                    {option.label}
                  </span>
                </button>
              );
            })}
          </div>
        </Block>
      </div>
    </SettingsCard>
  );
}
