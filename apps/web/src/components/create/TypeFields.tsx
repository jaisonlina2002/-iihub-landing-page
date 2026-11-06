"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";

import { Icon } from "@/components/landing/icons";
import { suggestAccounts, type AccountSuggestion } from "@/lib/api/account";
import { iconForType } from "@/lib/posts/post-form";
import {
  isChoiceOptions,
  schemaFor,
  selectOptions,
  SINGLE_PERSON_KEYS,
  TEAM_MEMBER_KEYS,
  type DetailErrors,
  type FieldDef,
} from "@/lib/posts/post-schema";
import { postTypeLabel } from "@/lib/posts/types";
import { initialsOf } from "@/lib/text";

/**
 * The part of the create form that belongs to the chosen post type: a plain
 * heading and one line about the type, then that type's own fields. Nothing
 * here is the same for every type: the fields, which are required, and the
 * choice cards all come from the type's schema. There is no box around the
 * section; the fields sit on the form itself.
 */

const HEADING = "font-heading";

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

/** Which detail keys hold the comma-separated people list the typeahead serves. */
const TEAM_MEMBER_KEY_SET: ReadonlySet<string> = new Set(TEAM_MEMBER_KEYS);
/** Which detail keys hold one mentor-type person rather than a list. */
const SINGLE_PERSON_KEY_SET: ReadonlySet<string> = new Set(SINGLE_PERSON_KEYS);

/** The name before any "(affiliation)" or "(role)" suffix: what the directory is searched on. */
function baseNameOf(token: string): string {
  const paren = token.indexOf("(");
  return (paren > 0 ? token.slice(0, paren) : token).trim();
}

/** The raw tokens of the field: comma-separated in list mode, the whole text in single mode. */
function tokensOf(text: string, mode: "list" | "single"): string[] {
  return mode === "list" ? text.split(",") : [text];
}

/**
 * The person field: "Team members" and the other people keys (list mode), and
 * the single-person "Faculty mentor" / "Thesis guide" fields (single mode).
 *
 * Pick-to-add, Instagram mention style: the dropdown only ever offers accounts
 * that really exist on the platform (a live `GET /api/account/suggest` - no
 * mock rows, no fallback names, no fake profiles), and the form value only
 * ever receives a name the directory confirmed - picked from the list, typed
 * out exactly as the directory returned it, or a "(role)" / "(affiliation)"
 * suffix after such a name. Names already saved in a draft pass through
 * untouched. Nothing else ever reaches the value: the input keeps showing it
 * while it is being typed, then drops it on blur with a "No users found" note.
 */
function PersonField({
  field,
  id,
  value,
  error,
  mode,
  onChange,
}: {
  field: FieldDef;
  id: string;
  value: string;
  error?: string;
  mode: "list" | "single";
  onChange: (value: string) => void;
}) {
  /** What the input shows: the committed value plus whatever is being typed now. */
  const [text, setText] = useState(value);
  const [open, setOpen] = useState(false);
  const [suggestions, setSuggestions] = useState<AccountSuggestion[]>([]);
  const [highlight, setHighlight] = useState(-1);
  /** The token a completed search belongs to, so the empty state never lags the query. */
  const [settledFor, setSettledFor] = useState<string | null>(null);
  /** A name the directory refused on blur, kept as the note under the input. */
  const [rejected, setRejected] = useState<string | null>(null);
  const requestRef = useRef(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const textRef = useRef(text);
  const focusedRef = useRef(false);
  /** The value the form holds, so our own writes are told apart from a draft loading in. */
  const emittedRef = useRef(value);
  /** Draft-saved tokens: already tagged before this session, they pass through. */
  const grandfathered = useRef<Set<string>>(
    new Set(
      tokensOf(value, mode).flatMap((token) => {
        const trimmed = token.trim();
        if (!trimmed) return [];
        const base = baseNameOf(trimmed).toLowerCase();
        return base ? [trimmed.toLowerCase(), base] : [trimmed.toLowerCase()];
      }),
    ),
  );
  /** Names the live directory confirmed this session: what typing may commit. */
  const known = useRef<Set<string>>(new Set());

  /** A token may be committed when the directory confirmed it or a draft saved it. */
  const isValid = (token: string): boolean => {
    const trimmed = token.trim();
    if (!trimmed) return false;
    const lower = trimmed.toLowerCase();
    if (grandfathered.current.has(lower) || known.current.has(lower)) return true;
    return known.current.has(baseNameOf(trimmed).toLowerCase());
  };

  /** The part of the input that is allowed into the form value. */
  const sanitize = (raw: string): string => {
    if (mode === "single") {
      const trimmed = raw.trim();
      return isValid(trimmed) ? trimmed : "";
    }
    return raw
      .split(",")
      .map((part) => part.trim())
      .filter((part) => part && isValid(part))
      .join(", ");
  };

  /** Write to the form value once; the echo of that write never counts as new input. */
  const emit = (next: string) => {
    if (next === emittedRef.current) return;
    emittedRef.current = next;
    onChange(next);
  };

  // A draft that loads in later carries names this session never looked up:
  // they were already tagged when they were saved, so they pass through.
  useEffect(() => {
    if (value === emittedRef.current) return;
    emittedRef.current = value;
    setText(value);
    for (const token of tokensOf(value, mode)) {
      const trimmed = token.trim();
      if (!trimmed) continue;
      grandfathered.current.add(trimmed.toLowerCase());
      grandfathered.current.add(baseNameOf(trimmed).toLowerCase());
    }
  }, [value, mode]);

  useEffect(() => {
    textRef.current = text;
  });

  // The async paths (a search answers, a blur settles) run long after their
  // render is gone; they read the current handlers through this ref.
  const live = useRef({ sanitize, emit });
  useEffect(() => {
    live.current = { sanitize, emit };
  });

  // The token being typed is whatever follows the last comma (list mode) or
  // the whole text (single mode); the directory is searched on its name part,
  // without any "(affiliation)" suffix.
  const typed = mode === "list" ? (text.split(",").pop() ?? "").trim() : text.trim();
  const query = baseNameOf(typed);

  useEffect(() => {
    if (!open || query.length < 2) {
      requestRef.current += 1; // any answer still in flight is now stale
      setSuggestions([]);
      setSettledFor(null);
      setHighlight(-1);
      return;
    }
    const requestId = ++requestRef.current;
    const timer = setTimeout(() => {
      void suggestAccounts(query)
        .then((rows) => {
          if (requestId !== requestRef.current) return;
          rows.forEach((row) => known.current.add(row.fullName.trim().toLowerCase()));
          // Names already in the form are not offered again; the affiliation
          // suffix counts as the same person as its bare name.
          const listed = new Set(
            (mode === "list" ? value.split(",") : [value]).flatMap((part) => {
              const trimmed = part.trim();
              return trimmed ? [trimmed.toLowerCase(), baseNameOf(trimmed).toLowerCase()] : [];
            }),
          );
          setSuggestions(rows.filter((row) => !listed.has(row.fullName.trim().toLowerCase())));
          setSettledFor(query);
          setHighlight(-1);
          // Pick-to-add: a name this answer just confirmed commits itself,
          // without waiting for a pick.
          live.current.emit(live.current.sanitize(textRef.current));
        })
        .catch(() => {
          if (requestId !== requestRef.current) return;
          setSettledFor(query);
        });
    }, 250);
    return () => clearTimeout(timer);
  }, [open, query, value, mode]);

  const pick = (person: AccountSuggestion) => {
    const name = person.fullName.trim();
    known.current.add(name.toLowerCase());
    let next: string;
    if (mode === "single") {
      // The mentor line reads "name (affiliation)", the way the drafts hold it.
      next = field.key === "mentor" && person.affiliation ? `${name} (${person.affiliation})` : name;
    } else {
      // The pick replaces the token being typed. A token the directory never
      // confirmed was never in the value, so there is nothing to remove for it.
      const committed = sanitize(text).split(",").map((part) => part.trim()).filter(Boolean);
      const rawLast = text.split(",").pop() ?? "";
      const kept = rawLast.trim() && isValid(rawLast) ? committed.slice(0, -1) : committed;
      // Earlier names stay, and nobody is ever tagged twice.
      const deduped = kept.filter((part) => part.toLowerCase() !== name.toLowerCase());
      deduped.push(name);
      next = deduped.join(", ");
    }
    setText(next);
    emit(next);
    setRejected(null);
    setOpen(false);
    setSuggestions([]);
    setSettledFor(null);
    setHighlight(-1);
    inputRef.current?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape") {
      if (open) {
        event.stopPropagation();
        event.preventDefault();
        setOpen(false);
      }
      return;
    }
    if (!open || suggestions.length === 0) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setHighlight((previous) => (previous + 1) % suggestions.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setHighlight((previous) => (previous <= 0 ? suggestions.length - 1 : previous - 1));
    } else if (event.key === "Enter" && highlight >= 0 && suggestions[highlight]) {
      event.preventDefault();
      pick(suggestions[highlight]);
    }
  };

  /**
   * Leaving the field settles what is in it: a trailing comma is cleaned up,
   * and a name the directory never confirmed is dropped from the input (and
   * from the value it never reached) with a "No users found" note. The
   * directory gets the last word first, in case the name was typed out
   * before its answer arrived.
   */
  const handleBlur = () => {
    focusedRef.current = false;
    setOpen(false);
    setHighlight(-1);
    const snapshot = text;
    const token = (mode === "list" ? snapshot.split(",").pop() ?? "" : snapshot).trim();
    const settle = () => {
      if (textRef.current !== snapshot) return; // they typed again: this blur is old
      const committed = sanitize(snapshot);
      const dropped = tokensOf(snapshot, mode)
        .map((part) => part.trim())
        .filter((part) => part && !isValid(part));
      if (!focusedRef.current) {
        // Back on the field already: leave their text alone, only the value settles.
        if (committed !== snapshot) setText(committed);
        if (dropped.length > 0) setRejected(dropped[dropped.length - 1]);
      }
      emit(committed);
    };
    if (token && !isValid(token) && baseNameOf(token).length >= 2) {
      void suggestAccounts(baseNameOf(token))
        .then((rows) => {
          rows.forEach((row) => known.current.add(row.fullName.trim().toLowerCase()));
          settle();
        })
        .catch(settle);
    } else {
      settle();
    }
  };

  const described = error ? `${id}-error` : field.hint ? `${id}-hint` : undefined;
  const invalid = error ? invalidCls : "";
  const listboxId = `${id}-listbox`;
  const showList = open && query.length >= 2;

  return (
    <div className="relative">
      <input
        id={id}
        ref={inputRef}
        type="text"
        role="combobox"
        value={text}
        maxLength={300}
        placeholder={field.placeholder}
        autoComplete="off"
        aria-invalid={error ? true : undefined}
        aria-required={field.required ? true : undefined}
        aria-describedby={described}
        aria-expanded={showList}
        aria-controls={listboxId}
        aria-autocomplete="list"
        aria-activedescendant={showList && highlight >= 0 ? `${id}-option-${highlight}` : undefined}
        onFocus={() => {
          focusedRef.current = true;
        }}
        onChange={(event) => {
          const raw = event.target.value;
          setText(raw);
          setRejected(null);
          setOpen(true); // the list belongs to what is being typed, not to focus alone
          // Pick-to-add: only a name the directory confirmed reaches the value.
          emit(sanitize(raw));
        }}
        onBlur={handleBlur}
        onKeyDown={onKeyDown}
        className={`mt-1.5 ${controlCls} ${invalid}`}
      />
      {showList && suggestions.length > 0 ? (
        <ul
          id={listboxId}
          role="listbox"
          aria-label="Platform members"
          data-testid="team-typeahead"
          className="absolute inset-x-0 top-[calc(100%+4px)] z-20 overflow-hidden rounded-xl border border-[#c3ceec] bg-white shadow-lg"
        >
          {suggestions.map((person, index) => (
            <li
              key={person.username || person.fullName}
              id={`${id}-option-${index}`}
              role="option"
              aria-selected={highlight === index}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => pick(person)}
              className={`flex cursor-pointer items-center gap-2.5 px-3 py-2 transition-colors ${
                highlight === index ? "bg-[#EEF2FF]" : "hover:bg-[#F8FAFC]"
              }`}
            >
              {person.avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={person.avatarUrl} alt="" className="h-8 w-8 shrink-0 rounded-full object-cover" />
              ) : (
                <span
                  aria-hidden="true"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#EEF2FF] text-xs font-bold text-[#3525cd]"
                >
                  {initialsOf(person.fullName)}
                </span>
              )}
              <span className="flex min-w-0 flex-col">
                <span className="truncate text-sm font-semibold text-[#0b1c30]">{person.fullName}</span>
                <span className="truncate text-xs text-[#565e74]">
                  {person.affiliation ?? (person.username ? `@${person.username}` : null)}
                </span>
              </span>
            </li>
          ))}
        </ul>
      ) : showList && settledFor === query && !isValid(typed) ? (
        <div
          id={listboxId}
          role="status"
          data-testid="team-typeahead"
          className="absolute inset-x-0 top-[calc(100%+4px)] z-20 rounded-xl border border-[#c3ceec] bg-white px-3 py-2.5 text-xs text-[#777587] shadow-lg"
        >
          No users found for &ldquo;{query}&rdquo;.
        </div>
      ) : null}
      {rejected ? (
        <p
          role="status"
          data-testid="person-rejected"
          className="mt-1.5 text-xs font-medium text-rose-600"
        >
          No users found for &ldquo;{rejected}&rdquo; — only platform members can be tagged.
        </p>
      ) : null}
    </div>
  );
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
              {field.kind === "text" &&
              (TEAM_MEMBER_KEY_SET.has(field.key) || SINGLE_PERSON_KEY_SET.has(field.key)) ? (
                <PersonField
                  mode={TEAM_MEMBER_KEY_SET.has(field.key) ? "list" : "single"}
                  field={field}
                  id={id}
                  value={values[field.key] ?? ""}
                  error={error}
                  onChange={(value) => onChange(field.key, value)}
                />
              ) : (
                <FieldControl field={field} id={id} value={values[field.key] ?? ""} error={error} onChange={(value) => onChange(field.key, value)} />
              )}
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
