"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";

import { searchAccounts, type AccountSuggestion } from "@/features/identity/api/account";
import type { FieldDef } from "@/features/post/post-schema";
import { initialsOf } from "@/shared/utils/text";

/**
 * A project's Team members: platform members found by search, and people who
 * are not on I2HUB added by hand, in one list.
 *
 * The value is a JSON list (see backend team-members.ts):
 *   { userId, name, username }                      a platform member
 *   { name, organisation?, role?, email? }          anyone else
 * An older plain "Name (Role), Name" value is read as people added by hand.
 * The server checks every account id and keeps emails out of the feed.
 */

export interface TeamEntry {
  userId?: string;
  name: string;
  username?: string;
  organisation?: string;
  role?: string;
  email?: string;
}

const EMAIL = /^[^\s@<>()]+@[^\s@<>()]+\.[a-z]{2,}$/i;
const MAX_MEMBERS = 20;

/** The saved value as a list: the JSON list, or an older "Name (Role), Name" line. */
export function parseTeamEntries(value: string): TeamEntry[] {
  const raw = value.trim();
  if (!raw) return [];
  if (raw.startsWith("[")) {
    try {
      const list: unknown = JSON.parse(raw);
      if (!Array.isArray(list)) return [];
      return list.flatMap((item): TeamEntry[] => {
        if (!item || typeof item !== "object") return [];
        const e = item as Record<string, unknown>;
        const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);
        const name = str(e.name);
        if (!name) return [];
        return [{ userId: str(e.userId), name, username: str(e.username), organisation: str(e.organisation), role: str(e.role), email: str(e.email) }];
      });
    } catch {
      return [];
    }
  }
  return raw
    .split(/,(?![^()]*\))/)
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const match = part.match(/^(.*?)\s*\(\s*([^)]+)\s*\)\s*$/);
      return match ? { name: match[1].trim() || part, role: match[2].trim() } : { name: part };
    });
}

/** The list as the value saves it ("" for an empty team). */
export function serializeTeamEntries(entries: readonly TeamEntry[]): string {
  if (entries.length === 0) return "";
  return JSON.stringify(
    entries.map((e) =>
      e.userId
        ? { userId: e.userId, name: e.name, username: e.username }
        : Object.fromEntries(
            Object.entries({ name: e.name, organisation: e.organisation, role: e.role, email: e.email }).filter(([, v]) => v),
          ),
    ),
  );
}

const sameEntry = (a: TeamEntry, b: TeamEntry): boolean =>
  a.userId || b.userId
    ? Boolean(a.userId && a.userId === b.userId)
    : a.email && b.email
      ? a.email.toLowerCase() === b.email.toLowerCase()
      : a.name.toLowerCase() === b.name.toLowerCase();

const inputCls =
  "w-full rounded-xl border border-slate-300/80 bg-[#F8FAFC] px-3.5 py-2.5 text-sm text-ink outline-none transition-colors placeholder:text-muted focus:border-primary focus:bg-white focus:ring-4 focus:ring-primary/15";
const smallInputCls =
  "w-full rounded-lg border border-slate-300/80 bg-white px-3 py-2 text-sm text-ink outline-none placeholder:text-muted focus:border-primary focus:ring-2 focus:ring-primary/15";

type Draft = { name: string; organisation: string; role: string; email: string };
const EMPTY_DRAFT: Draft = { name: "", organisation: "", role: "", email: "" };

export default function TeamMembersField({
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
  const entries = useMemo(() => parseTeamEntries(value), [value]);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<AccountSuggestion[]>([]);
  const [status, setStatus] = useState<"idle" | "loading" | "done" | "error">("idle");
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(-1);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const requestRef = useRef(0);

  const q = query.trim();
  const full = entries.length >= MAX_MEMBERS;

  useEffect(() => {
    if (q.length < 2) {
      requestRef.current += 1;
      setResults([]);
      setStatus("idle");
      return;
    }
    const requestId = ++requestRef.current;
    setStatus("loading");
    const timer = setTimeout(() => {
      searchAccounts(q)
        .then((rows) => {
          if (requestId !== requestRef.current) return;
          setResults(rows.filter((row) => row.id));
          setStatus("done");
          setHighlight(-1);
        })
        .catch(() => {
          if (requestId !== requestRef.current) return;
          setResults([]);
          setStatus("error");
        });
    }, 250);
    return () => clearTimeout(timer);
  }, [q]);

  const save = (next: TeamEntry[]) => onChange(serializeTeamEntries(next));

  const add = (entry: TeamEntry): boolean => {
    if (entries.some((existing) => sameEntry(existing, entry))) {
      setNote(`${entry.name} is already added.`);
      return false;
    }
    if (full) {
      setNote(`Up to ${MAX_MEMBERS} members.`);
      return false;
    }
    save([...entries, entry]);
    setNote(null);
    return true;
  };

  const addAccount = (person: AccountSuggestion) => {
    if (add({ userId: person.id, name: person.fullName.trim(), username: person.username || undefined })) {
      setQuery("");
      setOpen(false);
    }
  };

  const remove = (index: number) => {
    save(entries.filter((_, i) => i !== index));
    setNote(null);
  };

  const openDraft = () => {
    setDraft({ ...EMPTY_DRAFT, name: q });
    setOpen(false);
    setNote(null);
  };

  const submitDraft = () => {
    if (!draft) return;
    const name = draft.name.trim();
    if (!name) {
      setNote("Name is required.");
      return;
    }
    const email = draft.email.trim();
    if (email && !EMAIL.test(email)) {
      setNote("Enter a valid email.");
      return;
    }
    const entry: TeamEntry = {
      name,
      organisation: draft.organisation.trim() || undefined,
      role: draft.role.trim() || undefined,
      email: email || undefined,
    };
    if (add(entry)) {
      setDraft(null);
      setQuery("");
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape" && open) {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      return;
    }
    if (!open || results.length === 0) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setHighlight((h) => (h + 1) % results.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setHighlight((h) => (h <= 0 ? results.length - 1 : h - 1));
    } else if (event.key === "Enter" && highlight >= 0 && results[highlight]) {
      event.preventDefault();
      addAccount(results[highlight]);
    }
  };

  const listboxId = `${id}-listbox`;
  const showList = open && q.length >= 2 && status !== "idle";
  const described = error ? `${id}-error` : field.hint ? `${id}-hint` : undefined;

  return (
    <div className="mt-1.5 space-y-2">
      {entries.length > 0 ? (
        <ul aria-label={`${field.label}: added`} className="flex flex-wrap gap-1.5">
          {entries.map((entry, index) => (
            <li
              key={`${entry.userId ?? entry.email ?? entry.name}:${index}`}
              className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-[#C7D2FE] bg-[#EEF2FF] py-1 pl-1 pr-1 text-xs font-semibold text-primary"
            >
              <span aria-hidden="true" className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white text-[10px] font-bold">
                {initialsOf(entry.name)}
              </span>
              <span className="truncate">{entry.name}</span>
              {entry.role || entry.organisation ? (
                <span className="truncate font-medium text-primary/70">{entry.role ?? entry.organisation}</span>
              ) : null}
              <button
                type="button"
                aria-label={`Remove ${entry.name}`}
                onClick={() => remove(index)}
                className="flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-full hover:bg-[#dfe6ff] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
              >
                <svg viewBox="0 0 24 24" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true">
                  <path d="M6 6l12 12M18 6 6 18" />
                </svg>
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {draft ? (
        <div role="group" aria-label="New person" className="grid grid-cols-1 gap-2 rounded-xl border border-line-strong bg-white p-3 sm:grid-cols-2">
          <input
            aria-label="Full name"
            placeholder="Full name *"
            value={draft.name}
            maxLength={120}
            autoFocus
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            className={smallInputCls}
          />
          <input
            aria-label="Organisation"
            placeholder="Institution / organisation"
            value={draft.organisation}
            maxLength={120}
            onChange={(e) => setDraft({ ...draft, organisation: e.target.value })}
            className={smallInputCls}
          />
          <input
            aria-label="Role"
            placeholder="Designation / role"
            value={draft.role}
            maxLength={80}
            onChange={(e) => setDraft({ ...draft, role: e.target.value })}
            className={smallInputCls}
          />
          <input
            aria-label="Email"
            type="email"
            placeholder="Email (not shown publicly)"
            value={draft.email}
            maxLength={254}
            onChange={(e) => setDraft({ ...draft, email: e.target.value })}
            className={smallInputCls}
          />
          <div className="flex justify-end gap-2 sm:col-span-2">
            <button
              type="button"
              onClick={() => {
                setDraft(null);
                setNote(null);
              }}
              className="cursor-pointer rounded-lg px-3 py-1.5 text-xs font-semibold text-muted hover:bg-slate-100"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={submitDraft}
              className="cursor-pointer rounded-lg bg-primary px-3 py-1.5 text-xs font-bold text-white hover:bg-primary/90"
            >
              Add
            </button>
          </div>
        </div>
      ) : (
        <div className="relative">
          <input
            id={id}
            type="text"
            role="combobox"
            value={query}
            maxLength={100}
            disabled={full}
            placeholder={full ? `Up to ${MAX_MEMBERS} members` : "Search by name"}
            autoComplete="off"
            aria-invalid={error ? true : undefined}
            aria-describedby={described}
            aria-expanded={showList}
            aria-controls={listboxId}
            aria-autocomplete="list"
            aria-activedescendant={showList && highlight >= 0 ? `${id}-option-${highlight}` : undefined}
            onChange={(e) => {
              setQuery(e.target.value);
              setOpen(true);
              setNote(null);
            }}
            onFocus={() => setOpen(true)}
            onBlur={() => setOpen(false)}
            onKeyDown={onKeyDown}
            className={`${inputCls} ${error ? "!border-rose-400 !bg-rose-50/50" : ""} disabled:cursor-not-allowed disabled:opacity-60`}
          />
          {showList ? (
            <div
              id={listboxId}
              role="listbox"
              aria-label="Platform members"
              data-testid="team-typeahead"
              onMouseDown={(e) => e.preventDefault()}
              className="absolute inset-x-0 top-[calc(100%+4px)] z-20 overflow-hidden rounded-xl border border-line-strong bg-white shadow-lg"
            >
              {results.map((person, index) => (
                <div
                  key={person.id}
                  id={`${id}-option-${index}`}
                  role="option"
                  aria-selected={highlight === index}
                  className={`flex items-center gap-2.5 px-3 py-2 ${highlight === index ? "bg-[#EEF2FF]" : ""}`}
                >
                  {person.avatarUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img loading="lazy" decoding="async" src={person.avatarUrl} alt="" className="h-8 w-8 shrink-0 rounded-full object-cover" />
                  ) : (
                    <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#EEF2FF] text-xs font-bold text-primary">
                      {initialsOf(person.fullName)}
                    </span>
                  )}
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-sm font-semibold text-ink">{person.fullName}</span>
                    <span className="truncate text-xs text-muted">{person.affiliation ?? (person.username ? `@${person.username}` : "")}</span>
                  </span>
                  <button
                    type="button"
                    aria-label={`Add ${person.fullName}`}
                    onClick={() => addAccount(person)}
                    className="shrink-0 cursor-pointer rounded-lg border border-primary/30 px-2.5 py-1 text-xs font-bold text-primary hover:bg-primary-soft"
                  >
                    Add
                  </button>
                </div>
              ))}
              <div className="flex items-center justify-between gap-2 border-t border-[#E2E8F0] px-3 py-2 text-xs">
                <span role="status" className="text-muted">
                  {status === "loading" ? "Searching…" : status === "error" ? "Search failed. Try again." : results.length === 0 ? "No match" : ""}
                </span>
                <button type="button" onClick={openDraft} className="cursor-pointer font-bold text-primary hover:underline">
                  + Add new person
                </button>
              </div>
            </div>
          ) : null}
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
