'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { Building2, FileText } from 'lucide-react';

import { pageHref } from '@/features/organization/api/pages';
import { SEARCH_MIN_CHARS, suggestSearch, type SearchSuggestions } from '@/features/profile/api/people';
import { postTypeLabel } from '@/features/post/types';
import { initialsOf } from '@/shared/utils/text';

export interface SuggestionOption {
  key: string;
  href: string;
  label: string;
  sub: string | null;
  kind: 'person' | 'org' | 'post';
  avatarUrl?: string | null;
}

const DEBOUNCE_MS = 250;

/** The three groups as one list, in the order they are drawn, so the arrow keys can walk it. */
export function flattenSuggestions(data: SearchSuggestions | null): SuggestionOption[] {
  if (!data) return [];
  return [
    ...data.people.map((p): SuggestionOption => ({
      key: `p-${p.id}`,
      href: `/profile/${encodeURIComponent(p.username)}`,
      label: p.fullName,
      sub: [`@${p.username}`, p.location].filter(Boolean).join(' · '),
      kind: 'person',
      avatarUrl: p.avatarUrl,
    })),
    ...data.orgs.map((o): SuggestionOption => ({
      key: `o-${o.id}`,
      href: pageHref(o),
      label: o.name,
      sub: [o.kind === 'institution' ? 'Institution' : 'Organisation', o.city].filter(Boolean).join(' · '),
      kind: 'org',
      avatarUrl: o.logoUrl,
    })),
    ...data.posts.map((p): SuggestionOption => ({
      key: `t-${p.id}`,
      href: `/post/${p.id}`,
      label: p.title ?? 'Untitled post',
      sub: `${postTypeLabel(p.postType)} · ${p.author.displayName}`,
      kind: 'post',
    })),
  ];
}

/**
 * Typeahead data for what is typed: waits for a pause, asks once, drops a
 * stale answer. A failure just means no suggestions (Enter still searches).
 */
export function useSearchSuggestions(query: string): { options: SuggestionOption[]; loading: boolean } {
  const text = query.trim();
  const [state, setState] = useState<{ for: string; data: SearchSuggestions | null }>({ for: '', data: null });

  useEffect(() => {
    if (text.length < SEARCH_MIN_CHARS) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      suggestSearch(text, controller.signal)
        .then((data) => setState({ for: text, data }))
        .catch(() => {
          if (!controller.signal.aborted) setState({ for: text, data: null });
        });
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [text]);

  const options = useMemo(
    () => (text.length >= SEARCH_MIN_CHARS && state.for === text ? flattenSuggestions(state.data) : []),
    [state, text],
  );
  return { options, loading: text.length >= SEARCH_MIN_CHARS && state.for !== text };
}

const GROUP_TITLE: Record<SuggestionOption['kind'], string> = { person: 'People', org: 'Organisations', post: 'Posts' };

/** The dropdown. `activeKey` is the option the arrow keys are on. */
export function SuggestionPanel({
  id,
  options,
  activeKey,
  query,
  onPick,
}: {
  id: string;
  options: SuggestionOption[];
  activeKey: string | null;
  query: string;
  onPick: () => void;
}) {
  let last: SuggestionOption['kind'] | null = null;
  return (
    <div className="overflow-hidden rounded-2xl border border-line-strong bg-white text-left shadow-[0_12px_32px_rgba(30,27,75,0.18)]">
      <ul id={id} role="listbox" aria-label="Search suggestions" className="max-h-[70vh] overflow-y-auto py-1">
        {options.map((option) => {
          const heading = option.kind !== last ? GROUP_TITLE[option.kind] : null;
          last = option.kind;
          return (
            <li key={option.key} role="presentation">
              {heading ? <p className="px-4 pb-1 pt-2 text-[11px] font-bold uppercase tracking-wide text-slate-500">{heading}</p> : null}
              <Link
                id={`${id}-${option.key}`}
                role="option"
                aria-selected={activeKey === option.key}
                href={option.href}
                onClick={onPick}
                className={`flex items-center gap-3 px-4 py-2 text-sm text-ink hover:bg-[#f4f7ff] ${activeKey === option.key ? 'bg-[#eef2ff]' : ''}`}
              >
                {option.kind === 'person' ? (
                  option.avatarUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img loading="lazy" decoding="async" src={option.avatarUrl} alt="" className="h-8 w-8 shrink-0 rounded-full object-cover" />
                  ) : (
                    <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#eef2ff] text-xs font-bold text-primary">
                      {initialsOf(option.label)}
                    </span>
                  )
                ) : (
                  <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#eef2ff] text-primary">
                    {option.kind === 'org' ? <Building2 className="h-4 w-4" /> : <FileText className="h-4 w-4" />}
                  </span>
                )}
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{option.label}</span>
                  {option.sub ? <span className="block truncate text-xs text-slate-500">{option.sub}</span> : null}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      <Link
        href={`/search?q=${encodeURIComponent(query.trim())}`}
        onClick={onPick}
        className="block border-t border-[#e3e9f8] px-4 py-2.5 text-sm font-semibold text-primary hover:bg-[#f4f7ff]"
      >
        See all results for &ldquo;{query.trim()}&rdquo;
      </Link>
    </div>
  );
}
