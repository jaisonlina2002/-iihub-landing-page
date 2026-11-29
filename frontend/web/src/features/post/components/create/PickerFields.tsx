"use client";

import { CalendarDays, Clock, Link2, LocateFixed, MapPin, X } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";

/**
 * Pickers for the create form's `datetime`, `availability` and `map` fields
 * (post-schema.ts). Each one still saves a plain string in the post's details.
 * They share the form's input look: one 42px box per field, so they line up
 * with the text fields beside them.
 */

const control =
  "w-full rounded-xl border border-slate-300/80 bg-[#F8FAFC] px-3.5 py-2.5 text-sm text-ink outline-none transition-colors placeholder:text-muted focus:border-primary focus:bg-white focus:ring-4 focus:ring-primary/15";
/** A box that looks like one input but holds several controls. */
const box =
  "flex h-[42px] items-center rounded-xl border border-slate-300/80 bg-[#F8FAFC] text-sm text-ink transition-colors focus-within:border-primary focus-within:bg-white focus-within:ring-4 focus-within:ring-primary/15";
/** A bare input inside a box. */
const bare = "min-w-0 bg-transparent text-sm text-ink outline-none [color-scheme:light]";
const invalidCls = "!border-rose-400 !bg-rose-50/50";
const icon = "h-4 w-4 shrink-0 text-muted";

interface PickerProps {
  id: string;
  label: string;
  value: string;
  invalid?: boolean;
  required?: boolean;
  describedBy?: string;
  onChange: (value: string) => void;
}

/** One side of a box: an icon (or a short word) and its input. */
function Slot({ lead, children, className = "" }: { lead: ReactNode; children: ReactNode; className?: string }) {
  return (
    <label className={`flex h-full min-w-0 cursor-text items-center gap-2 px-3 ${className}`}>
      {lead}
      {children}
    </label>
  );
}

const Divider = () => <span aria-hidden="true" className="h-5 w-px shrink-0 bg-slate-300/80" />;

/* ------------------------------------------------------------ date + time */

/** A date and an optional time in one box: "2027-01-10" or "2027-01-10T10:00". */
export function DateTimePicker({ id, label, value, invalid, required, describedBy, onChange }: PickerProps) {
  const [date = "", savedTime = ""] = value.split("T");
  // A time picked before the date is kept until the date arrives.
  const [time, setTime] = useState(savedTime);
  useEffect(() => setTime(savedTime), [savedTime]);
  const emit = (nextDate: string, nextTime: string) => onChange(nextDate ? (nextTime ? `${nextDate}T${nextTime}` : nextDate) : "");
  return (
    <div className={`mt-1.5 ${box} ${invalid ? invalidCls : ""}`}>
      <Slot lead={<CalendarDays className={icon} aria-hidden="true" />} className="flex-1">
        <input
          id={id}
          type="date"
          value={date}
          aria-invalid={invalid ? true : undefined}
          aria-required={required ? true : undefined}
          aria-describedby={describedBy}
          onChange={(e) => emit(e.target.value, time)}
          className={`${bare} w-full`}
        />
      </Slot>
      <Divider />
      <Slot lead={<Clock className={icon} aria-hidden="true" />} className="w-[8.5rem] shrink-0">
        <input
          type="time"
          aria-label={`${label} time`}
          value={time}
          onChange={(e) => {
            setTime(e.target.value);
            emit(date, e.target.value);
          }}
          className={`${bare} w-full`}
        />
      </Slot>
    </div>
  );
}

/* ------------------------------------------------------------ availability */

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

/** "Mon–Fri, 10:00–17:00" → the picked days and the opening hours; null when it is not in that shape. */
export function parseAvailability(text: string): { days: Set<number>; open: string; close: string } | null {
  const raw = text.trim();
  if (!raw) return { days: new Set(), open: "", close: "" };
  const days = new Set<number>();
  let open = "";
  let close = "";
  for (const part of raw.split(",").map((p) => p.trim()).filter(Boolean)) {
    const hours = /^(\d{1,2}:\d{2})\s*[–-]\s*(\d{1,2}:\d{2})$/.exec(part);
    if (hours) {
      open = hours[1].padStart(5, "0");
      close = hours[2].padStart(5, "0");
      continue;
    }
    const range = /^([A-Za-z]{3})\s*[–-]\s*([A-Za-z]{3})$/.exec(part);
    const at = (d: string) => DAYS.findIndex((day) => day.toLowerCase() === d.toLowerCase());
    if (range) {
      const from = at(range[1]);
      const to = at(range[2]);
      if (from < 0 || to < 0 || to < from) return null;
      for (let i = from; i <= to; i++) days.add(i);
      continue;
    }
    const one = at(part);
    if (one < 0) return null;
    days.add(one);
  }
  return { days, open, close };
}

/** The picked days and hours as the card shows them: "Mon–Fri, 10:00–17:00". */
export function formatAvailability(days: Set<number>, open: string, close: string): string {
  const sorted = [...days].sort((a, b) => a - b);
  const runs: string[] = [];
  for (let i = 0; i < sorted.length; ) {
    let j = i;
    while (j + 1 < sorted.length && sorted[j + 1] === sorted[j] + 1) j++;
    if (j - i >= 2) runs.push(`${DAYS[sorted[i]]}–${DAYS[sorted[j]]}`);
    else for (let k = i; k <= j; k++) runs.push(DAYS[sorted[k]]);
    i = j + 1;
  }
  const hours = open && close ? `${open}–${close}` : "";
  return [...runs, ...(hours ? [hours] : [])].join(", ");
}

/** Seven day buttons in one row, then the opening hours in one box; saved as text. */
export function AvailabilityPicker({ id, label, value, invalid, describedBy, onChange }: PickerProps) {
  const parsed = parseAvailability(value);
  const [days, setDays] = useState<Set<number>>(parsed?.days ?? new Set());
  const [open, setOpen] = useState(parsed?.open ?? "");
  const [close, setClose] = useState(parsed?.close ?? "");
  const emit = (d: Set<number>, o: string, c: string) => onChange(formatAvailability(d, o, c));
  return (
    <div className="mt-1.5 grid grid-cols-1 gap-2 md:grid-cols-[minmax(0,1fr)_minmax(0,17rem)]" aria-describedby={describedBy}>
      <div id={id} role="group" aria-label={`${label}: days`} className="grid grid-cols-7 gap-1">
        {DAYS.map((day, index) => {
          const on = days.has(index);
          return (
            <button
              key={day}
              type="button"
              aria-pressed={on}
              onClick={() => {
                const next = new Set(days);
                if (on) next.delete(index);
                else next.add(index);
                setDays(next);
                emit(next, open, close);
              }}
              className={`h-[42px] cursor-pointer rounded-xl border text-xs font-semibold transition-colors focus:outline-none focus-visible:ring-4 focus-visible:ring-primary/15 ${
                on
                  ? "border-primary bg-primary text-white"
                  : `border-slate-300/80 bg-[#F8FAFC] text-muted hover:border-primary/40 hover:text-ink ${invalid ? invalidCls : ""}`
              }`}
            >
              {day}
            </button>
          );
        })}
      </div>
      <div className={box}>
        <Slot lead={<span className="text-xs font-semibold text-muted">From</span>} className="flex-1">
          <input
            type="time"
            aria-label={`${label}: opens`}
            value={open}
            onChange={(e) => {
              setOpen(e.target.value);
              emit(days, e.target.value, close);
            }}
            className={`${bare} w-full`}
          />
        </Slot>
        <Divider />
        <Slot lead={<span className="text-xs font-semibold text-muted">To</span>} className="flex-1">
          <input
            type="time"
            aria-label={`${label}: closes`}
            value={close}
            onChange={(e) => {
              setClose(e.target.value);
              emit(days, open, e.target.value);
            }}
            className={`${bare} w-full`}
          />
        </Slot>
      </div>
      {parsed === null && value.trim() ? <p className="text-xs text-muted md:col-span-2">Current: {value}</p> : null}
    </div>
  );
}

/* ------------------------------------------------------------ map location */

/** A map location: pin where you are, or paste a map link. Folds away to one input-sized line. */
export function MapPicker({ id, label, value, invalid, describedBy, onChange }: PickerProps) {
  const [expanded, setExpanded] = useState(false);
  const [mode, setMode] = useState<"pin" | "link">("pin");
  const [link, setLink] = useState(value);
  const [note, setNote] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);

  const close = () => {
    setExpanded(false);
    setNote(null);
  };

  const pin = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setNote("Location unavailable. Paste a link instead.");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocating(false);
        const lat = position.coords.latitude.toFixed(6);
        const lng = position.coords.longitude.toFixed(6);
        onChange(`https://www.google.com/maps?q=${lat},${lng}`);
        close();
      },
      (error) => {
        setLocating(false);
        setNote(
          error.code === error.PERMISSION_DENIED
            ? "Location is blocked. Allow it in the browser, or paste a link."
            : error.code === error.TIMEOUT
              ? "Location timed out. Try again, or paste a link."
              : "Location unavailable. Paste a link instead.",
        );
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  const saveLink = () => {
    const url = link.trim();
    if (!/^https?:\/\/\S+\.\S+/i.test(url)) {
      setNote("Enter a map link starting with https://.");
      return;
    }
    onChange(url);
    close();
  };

  if (!expanded) {
    return value ? (
      <div id={id} className={`mt-1.5 ${box} px-3`}>
        <MapPin className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
        <a href={value} target="_blank" rel="noopener noreferrer" className="ml-2 min-w-0 flex-1 truncate font-semibold text-primary hover:underline">
          Open in Maps
        </a>
        <button type="button" onClick={() => setExpanded(true)} className="cursor-pointer rounded-lg px-2 py-1 text-xs font-semibold text-primary hover:bg-primary-soft">
          Change
        </button>
        <button
          type="button"
          aria-label="Remove"
          onClick={() => onChange("")}
          className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-muted hover:bg-slate-100 hover:text-ink"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    ) : (
      <div id={id} className="mt-1.5">
        <button
          type="button"
          aria-describedby={describedBy}
          aria-expanded={false}
          onClick={() => setExpanded(true)}
          className={`${box} w-full cursor-pointer gap-2 px-3.5 text-left text-muted hover:border-primary/40 hover:text-ink ${invalid ? invalidCls : ""}`}
        >
          <MapPin className={icon} aria-hidden="true" />
          Add {label.toLowerCase()}
        </button>
      </div>
    );
  }

  return (
    <div id={id} className="mt-1.5 space-y-2.5 rounded-xl border border-primary/40 bg-white p-2.5 ring-4 ring-primary/10">
      <div className="flex items-center gap-2">
        <div role="tablist" aria-label={label} className="grid flex-1 grid-cols-2 rounded-lg bg-slate-100 p-0.5 text-xs font-semibold">
          {(["pin", "link"] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="tab"
              aria-selected={mode === m}
              onClick={() => {
                setMode(m);
                setNote(null);
              }}
              className={`flex cursor-pointer items-center justify-center gap-1.5 rounded-md py-1.5 ${mode === m ? "bg-white text-ink shadow-sm" : "text-muted"}`}
            >
              {m === "pin" ? <LocateFixed className="h-3.5 w-3.5" aria-hidden="true" /> : <Link2 className="h-3.5 w-3.5" aria-hidden="true" />}
              {m === "pin" ? "Pin location" : "Paste link"}
            </button>
          ))}
        </div>
        <button
          type="button"
          aria-label="Close"
          onClick={close}
          className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg text-muted hover:bg-slate-100 hover:text-ink"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
      {mode === "pin" ? (
        <button
          type="button"
          onClick={pin}
          disabled={locating}
          className="flex h-[38px] w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-primary text-xs font-bold text-white hover:bg-primary/90 disabled:opacity-60"
        >
          <LocateFixed className="h-4 w-4" aria-hidden="true" />
          {locating ? "Locating…" : "Use my current location"}
        </button>
      ) : (
        <div className="flex gap-2">
          <input
            type="url"
            aria-label={`${label} link`}
            value={link}
            placeholder="Google Maps link"
            onChange={(e) => setLink(e.target.value)}
            className={`${control} h-[38px] py-0`}
          />
          <button type="button" onClick={saveLink} className="h-[38px] shrink-0 cursor-pointer rounded-lg bg-primary px-3.5 text-xs font-bold text-white hover:bg-primary/90">
            Save
          </button>
        </div>
      )}
      {note ? (
        <p role="status" className="text-xs font-medium text-rose-600">
          {note}
        </p>
      ) : null}
    </div>
  );
}
