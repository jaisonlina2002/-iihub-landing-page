'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Search } from 'lucide-react';

import { SuggestionPanel, useSearchSuggestions } from './SearchSuggestions';

/**
 * Where a typed search goes. One function so the bar and the search page can
 * never disagree: `/search?q=…`, or bare `/search` for an empty field (the page
 * then shows what can be searched instead of no results).
 */
export function searchHref(query: string): string {
  const q = query.trim();
  return q ? `/search?q=${encodeURIComponent(q)}` : '/search';
}

/**
 * The bar's search entry point: a field from `sm` up, a single icon below it
 * (a 360px bar cannot hold a field, the bell and the account pill as well).
 *
 * It is a form, not a live filter: submitting goes to /search, which owns the
 * results. The field is uncontrolled by the page, so this stays cheap on every
 * screen that renders the header; it reads `?q=` from the URL itself when the
 * person is already on the search page.
 */
export default function SiteSearch() {
  const pathname = usePathname() ?? '';
  const router = useRouter();
  const [value, setValue] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState<string | null>(null);
  const { options } = useSearchSuggestions(value);
  const showPanel = open && options.length > 0;

  // Keep the bar in step with the address bar (a shared link, or the page's own
  // field). Reading window.location avoids useSearchParams, which would force
  // every screen under the header into a Suspense boundary.
  useEffect(() => {
    setValue(new URLSearchParams(window.location.search).get('q') ?? '');
  }, [pathname]);

  return (
    <>
      <div className="relative z-50 hidden min-w-0 flex-1 justify-center px-2 sm:flex">
        <form
          role="search"
          aria-label="Search I2HUB"
          className="w-full max-w-md"
          onClick={(event) => event.stopPropagation()}
          onSubmit={(event) => {
            event.preventDefault();
            setOpen(false);
            const chosen = options.find((option) => option.key === active);
            router.push(chosen ? chosen.href : searchHref(value));
          }}
        >
          <div className="relative" onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false); }}>
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#c7d2fe]"
              strokeWidth={2}
              aria-hidden="true"
            />
            <input
              type="search"
              name="q"
              value={value}
              onChange={(event) => {
                setValue(event.target.value);
                setOpen(true);
                setActive(null);
              }}
              onFocus={() => setOpen(true)}
              onMouseDown={(event) => event.stopPropagation()}
              onClick={(event) => {
                // A click on the field is a search action: keep it here and make
                // sure no parent link (e.g. the create-post CTA) claims it.
                event.stopPropagation();
                event.currentTarget.focus();
              }}
              role="combobox"
              aria-expanded={showPanel}
              aria-controls="site-search-suggestions"
              aria-autocomplete="list"
              aria-activedescendant={active ? `site-search-suggestions-${active}` : undefined}
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  setOpen(false);
                  return;
                }
                if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && options.length > 0) {
                  event.preventDefault();
                  setOpen(true);
                  const index = options.findIndex((option) => option.key === active);
                  const next = event.key === 'ArrowDown' ? index + 1 : index - 1;
                  setActive(next < 0 ? null : options[next % options.length]!.key);
                }
              }}
              placeholder="Search posts, people, colleges…"
              aria-label="Search posts, people and colleges"
              autoComplete="off"
              className="h-10 w-full rounded-full border border-white/20 bg-white/10 pl-9 pr-3 text-sm text-white transition-colors placeholder:text-[#c7d2fe]/80 hover:bg-white/15 focus:border-white/50 focus:bg-white/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white [&::-webkit-search-cancel-button]:hidden"
            />
            {showPanel ? (
              <div className="absolute left-0 right-0 top-full z-50 mt-2">
                <SuggestionPanel id="site-search-suggestions" options={options} activeKey={active} query={value} onPick={() => setOpen(false)} />
              </div>
            ) : null}
          </div>
        </form>
      </div>

      {/* Narrow screens: the icon is the same destination, one tap away. It
          keeps the query when the person is already on the search page. */}
      <button
        type="button"
        aria-label="Search I2HUB"
        onClick={(event) => {
          event.stopPropagation();
          router.push(searchHref(value));
        }}
        className="relative z-50 flex h-9 w-9 shrink-0 cursor-pointer touch:h-11 touch:w-11 items-center justify-center rounded-full border border-white/25 bg-white/10 text-[#dad7ff] transition-colors hover:bg-white/20 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:hidden"
      >
        <Search className="h-[20px] w-[20px]" strokeWidth={2} aria-hidden="true" />
      </button>
    </>
  );
}
