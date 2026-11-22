'use client';

import Link from 'next/link';
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';

import { searchPages, type PageKind, type PageRef } from '@/features/organization/api/affiliations';
import type { PageLink } from '@/features/profile/entries';

/** Wait this long after the last keystroke before searching. */
export const PICKER_DEBOUNCE_MS = 250;

/**
 * A name field that can link to an I2HUB page, LinkedIn-style. Typing keeps
 * the entry as plain text; choosing a suggestion links it (the person then
 * shows on that page's People tab). Editing the text after linking unlinks it,
 * so a link can never point at a page with a different name.
 *
 * ARIA combobox pattern: arrow keys move through the list, Enter picks,
 * Escape closes.
 */
export default function PagePicker({
  id,
  value,
  page,
  kind,
  placeholder,
  invalid,
  className,
  onChange,
}: {
  id: string;
  value: string;
  page: PageLink | null | undefined;
  /** Limit suggestions to one kind (education: institutions only). */
  kind?: PageKind;
  placeholder?: string;
  invalid?: boolean;
  className?: string;
  onChange: (next: { text: string; page: PageLink | null }) => void;
}) {
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState<PageRef[]>([]);
  const [active, setActive] = useState(-1);
  const [loading, setLoading] = useState(false);
  const typed = useRef(false);
  const seq = useRef(0);

  // Search only after the person typed (not on load), debounced; ignore stale answers.
  useEffect(() => {
    if (!typed.current) return;
    const term = value.trim();
    if (term.length < 2) {
      setResults([]);
      setLoading(false);
      return;
    }
    const mine = ++seq.current;
    setLoading(true);
    const timer = setTimeout(() => {
      searchPages(term, kind)
        .then((pages) => {
          if (mine !== seq.current) return;
          setResults(pages);
          setActive(pages.length ? 0 : -1);
        })
        .catch(() => {
          if (mine === seq.current) setResults([]);
        })
        .finally(() => {
          if (mine === seq.current) setLoading(false);
        });
    }, PICKER_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [value, kind]);

  const choose = (choice: PageRef) => {
    typed.current = false;
    onChange({ text: choice.name, page: { kind: choice.kind, id: choice.id, name: choice.name, slug: choice.slug } });
    setOpen(false);
    setResults([]);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (!open || results.length === 0) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActive((i) => (i + 1) % results.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((i) => (i <= 0 ? results.length - 1 : i - 1));
    } else if (event.key === 'Enter' && active >= 0) {
      event.preventDefault();
      choose(results[active]);
    } else if (event.key === 'Escape') {
      setOpen(false);
    }
  };

  const showList = open && value.trim().length >= 2 && !page;

  return (
    <div className="relative">
      <input
        id={id}
        role="combobox"
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={showList && active >= 0 ? `${listId}-${active}` : undefined}
        autoComplete="off"
        value={value}
        placeholder={placeholder}
        aria-invalid={invalid}
        className={className}
        onChange={(event) => {
          typed.current = true;
          setOpen(true);
          // Any edit unlinks: the text no longer names the picked page.
          onChange({ text: event.target.value, page: null });
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={onKeyDown}
      />

      {page ? (
        <p className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-600">
          <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2 py-0.5 font-semibold text-indigo-800 ring-1 ring-inset ring-indigo-200">
            <svg aria-hidden="true" viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            Linked to the I2HUB page
          </span>
          <span>
            Your name and this role show on its People tab while your profile is public and you are 18 or older.
            Unlink any time.{' '}
            <Link href="/privacy" className="font-semibold text-indigo-700 underline">
              Privacy notice
            </Link>
          </span>
          <button
            type="button"
            className="font-semibold text-slate-700 underline hover:text-slate-900"
            onClick={() => onChange({ text: value, page: null })}
          >
            Unlink
          </button>
        </p>
      ) : null}

      {showList ? (
        <ul
          id={listId}
          role="listbox"
          aria-label="Matching I2HUB pages"
          className="absolute z-20 mt-1 max-h-72 w-full overflow-auto rounded-xl border border-slate-200 bg-white py-1 shadow-lg"
        >
          {loading && results.length === 0 ? (
            <li className="px-3 py-2 text-sm text-slate-500">Searching…</li>
          ) : results.length === 0 ? (
            <li className="px-3 py-2 text-sm text-slate-500">
              No I2HUB page matches. It will be saved as typed.
            </li>
          ) : (
            results.map((result, index) => (
              <li
                key={`${result.kind}:${result.id}`}
                id={`${listId}-${index}`}
                role="option"
                aria-selected={index === active}
                // mousedown, not click: picks before the input's blur closes the list.
                onMouseDown={(event) => {
                  event.preventDefault();
                  choose(result);
                }}
                onMouseEnter={() => setActive(index)}
                className={`flex cursor-pointer items-center gap-3 px-3 py-2 text-sm ${index === active ? 'bg-indigo-50' : ''}`}
              >
                {result.logoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img loading="lazy" decoding="async" src={result.logoUrl} alt="" className="h-8 w-8 rounded-md object-cover" />
                ) : (
                  <span aria-hidden="true" className="flex h-8 w-8 items-center justify-center rounded-md bg-slate-100 text-xs font-bold text-slate-600">
                    {result.name.slice(0, 2).toUpperCase()}
                  </span>
                )}
                <span className="min-w-0">
                  <span className="block truncate font-semibold text-slate-900">{result.name}</span>
                  <span className="block text-xs text-slate-500">
                    {result.kind === 'organization' ? 'Organisation' : 'Institution'}
                    {result.city ? ` · ${result.city}` : ''}
                  </span>
                </span>
              </li>
            ))
          )}
        </ul>
      ) : null}
    </div>
  );
}
