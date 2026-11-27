"use client";

import { forwardRef, useEffect, useId, useImperativeHandle, useRef, useState } from "react";

import { suggestSearch, type PersonHit } from "@/features/profile/api/people";

/** Most people shown under the box at once. */
const MAX_SUGGESTIONS = 5;

/**
 * The "@name" being typed just before the cursor, or null.
 *
 * Same rule as the server's mention parser: the "@" starts the text or follows
 * a character that cannot be part of a username, so "me@home.in" is not a mention.
 */
export function mentionQueryAt(text: string, caret: number): { start: number; query: string } | null {
  const before = text.slice(0, caret);
  const match = /(?:^|[^a-z0-9._@])@([a-z0-9._]{0,30})$/i.exec(before);
  if (!match) return null;
  const query = match[1] ?? "";
  return { start: caret - query.length - 1, query };
}

type Props = Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, "value" | "onChange"> & {
  value: string;
  onValueChange: (value: string) => void;
};

/**
 * A textarea that suggests people while an "@name" is being typed. Picking one
 * (click, Enter or Tab) writes "@username " into the text; the server turns it
 * into a mention when the comment is saved.
 */
const MentionTextarea = forwardRef<HTMLTextAreaElement, Props>(function MentionTextarea(
  { value, onValueChange, onKeyDown, onBlur, className, ...rest },
  forwardedRef,
) {
  const inner = useRef<HTMLTextAreaElement>(null);
  useImperativeHandle(forwardedRef, () => inner.current as HTMLTextAreaElement);
  const listId = useId();
  const [mention, setMention] = useState<{ start: number; query: string } | null>(null);
  const [people, setPeople] = useState<PersonHit[]>([]);
  const [active, setActive] = useState(0);

  // Ask the server once the person pauses, and drop answers to older queries.
  useEffect(() => {
    if (!mention || mention.query.length < 1) {
      setPeople([]);
      return undefined;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const result = await suggestSearch(`@${mention.query}`, controller.signal);
        setPeople(result.people.slice(0, MAX_SUGGESTIONS));
        setActive(0);
      } catch {
        setPeople([]);
      }
    }, 200);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [mention]);

  const open = mention !== null && people.length > 0;

  const track = (text: string, caret: number) => setMention(mentionQueryAt(text, caret));

  const pick = (person: PersonHit) => {
    if (!mention) return;
    const end = mention.start + 1 + mention.query.length;
    const insert = `@${person.username} `;
    const next = value.slice(0, mention.start) + insert + value.slice(end);
    onValueChange(next);
    setMention(null);
    setPeople([]);
    const caret = mention.start + insert.length;
    requestAnimationFrame(() => {
      inner.current?.focus();
      inner.current?.setSelectionRange(caret, caret);
    });
  };

  return (
    <div className="relative">
      <textarea
        {...rest}
        ref={inner}
        value={value}
        className={className}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open ? `${listId}-${active}` : undefined}
        onChange={(e) => {
          onValueChange(e.target.value);
          track(e.target.value, e.target.selectionStart ?? e.target.value.length);
        }}
        onClick={(e) => track(value, e.currentTarget.selectionStart ?? value.length)}
        onKeyDown={(e) => {
          if (open) {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              const step = e.key === "ArrowDown" ? 1 : -1;
              setActive((i) => (i + step + people.length) % people.length);
              return;
            }
            if (e.key === "Enter" || e.key === "Tab") {
              e.preventDefault();
              const person = people[active];
              if (person) pick(person);
              return;
            }
            if (e.key === "Escape") {
              // Close the list only; the reply box stays open.
              e.preventDefault();
              e.stopPropagation();
              setMention(null);
              setPeople([]);
              return;
            }
          }
          onKeyDown?.(e);
        }}
        onBlur={(e) => {
          // Let a click on a suggestion land before the list closes.
          window.setTimeout(() => setMention(null), 150);
          onBlur?.(e);
        }}
      />
      {open ? (
        <ul
          id={listId}
          role="listbox"
          aria-label="People to mention"
          className="absolute left-0 right-0 top-full z-20 mt-1 max-h-60 overflow-y-auto rounded-xl border border-line bg-white py-1 shadow-lg"
        >
          {people.map((person, i) => (
            <li
              key={person.id}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => {
                e.preventDefault();
                pick(person);
              }}
              onMouseEnter={() => setActive(i)}
              className={`flex cursor-pointer items-center gap-2.5 px-3 py-2 text-sm ${i === active ? "bg-primary-soft" : ""}`}
            >
              {person.avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img loading="lazy" decoding="async" src={person.avatarUrl} alt="" className="h-7 w-7 shrink-0 rounded-full object-cover" />
              ) : (
                <span aria-hidden="true" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary-soft text-xs font-bold text-primary">
                  {person.fullName.trim().slice(0, 2).toUpperCase()}
                </span>
              )}
              <span className="min-w-0">
                <span className="block truncate font-semibold text-ink">{person.fullName}</span>
                <span className="block truncate text-xs text-muted">@{person.username}</span>
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
});

export default MentionTextarea;
