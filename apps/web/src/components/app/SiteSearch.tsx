'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Search } from 'lucide-react';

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

  // Keep the bar in step with the address bar (a shared link, or the page's own
  // field). Reading window.location avoids useSearchParams, which would force
  // every screen under the header into a Suspense boundary.
  useEffect(() => {
    setValue(new URLSearchParams(window.location.search).get('q') ?? '');
  }, [pathname]);

  return (
    <>
      <div className="hidden min-w-0 flex-1 justify-center px-2 sm:flex">
        <form
          role="search"
          aria-label="Search I2HUB"
          className="w-full max-w-md"
          onSubmit={(event) => {
            event.preventDefault();
            router.push(searchHref(value));
          }}
        >
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#c7d2fe]"
              strokeWidth={2}
              aria-hidden="true"
            />
            <input
              type="search"
              name="q"
              value={value}
              onChange={(event) => setValue(event.target.value)}
              placeholder="Search posts, people, colleges…"
              aria-label="Search posts, people and colleges"
              autoComplete="off"
              className="h-10 w-full rounded-full border border-white/20 bg-white/10 pl-9 pr-3 text-sm text-white transition-colors placeholder:text-[#c7d2fe]/80 hover:bg-white/15 focus:border-white/50 focus:bg-white/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white [&::-webkit-search-cancel-button]:hidden"
            />
          </div>
        </form>
      </div>

      {/* Narrow screens: the icon is the same destination, one tap away. It
          keeps the query when the person is already on the search page. */}
      <Link
        href={searchHref(value)}
        aria-label="Search I2HUB"
        className="relative flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full border border-white/25 bg-white/10 text-[#dad7ff] transition-colors hover:bg-white/20 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:hidden"
      >
        <Search className="h-[20px] w-[20px]" strokeWidth={2} aria-hidden="true" />
      </Link>
    </>
  );
}
