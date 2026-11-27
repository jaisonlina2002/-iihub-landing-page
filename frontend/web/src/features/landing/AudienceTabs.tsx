'use client';

import Link from 'next/link';
import { useState, type KeyboardEvent } from 'react';

import { AUDIENCES } from './content';

/**
 * "I am a..." switcher (FRD 2.2). One tab per user class; the panel shows what
 * that class does on IIHub and sends them to the right sign-up. Standard tabs
 * pattern: arrow keys move between tabs, only the active panel is rendered.
 * Flat on purpose: underlined tabs and a plain list, no boxes.
 */
export default function AudienceTabs() {
  const [active, setActive] = useState(0);
  const current = AUDIENCES[active];

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let next = index;
    if (event.key === 'ArrowRight') next = (index + 1) % AUDIENCES.length;
    else if (event.key === 'ArrowLeft') next = (index - 1 + AUDIENCES.length) % AUDIENCES.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = AUDIENCES.length - 1;
    else return;
    event.preventDefault();
    setActive(next);
    document.getElementById(`audience-tab-${AUDIENCES[next].id}`)?.focus();
  }

  return (
    <div>
      <div
        role="tablist"
        aria-label="Choose who you are"
        className="flex gap-7 overflow-x-auto border-b border-slate-200 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {AUDIENCES.map((a, i) => (
          <button
            key={a.id}
            id={`audience-tab-${a.id}`}
            type="button"
            role="tab"
            aria-selected={active === i}
            aria-controls={`audience-panel-${a.id}`}
            tabIndex={active === i ? 0 : -1}
            onClick={() => setActive(i)}
            onKeyDown={(e) => onKeyDown(e, i)}
            className={`-mb-px min-h-[44px] shrink-0 cursor-pointer whitespace-nowrap border-b-2 pb-3 pt-2 text-sm font-semibold transition-colors duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-indigo-600 ${
              active === i
                ? 'border-indigo-600 text-indigo-700'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            {a.tab}
          </button>
        ))}
      </div>

      {/* `key` replays the entrance each time the tab changes. */}
      <div
        key={current.id}
        role="tabpanel"
        id={`audience-panel-${current.id}`}
        aria-labelledby={`audience-tab-${current.id}`}
        className="lp-swap grid grid-cols-1 gap-8 pt-10 lg:grid-cols-[1fr_1fr] lg:gap-16"
      >
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">{current.who}</p>
          <h3 className="font-heading mt-3 text-3xl font-semibold leading-tight tracking-tight text-slate-900 text-balance sm:text-4xl">
            {current.headline}
          </h3>
          <Link
            href={current.cta.href}
            className="mt-7 inline-flex min-h-[48px] cursor-pointer items-center justify-center gap-2 rounded-xl bg-indigo-600 px-6 text-sm font-semibold text-white shadow-lg shadow-indigo-600/25 transition-colors duration-200 hover:bg-indigo-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
          >
            {current.cta.label}
            <span aria-hidden="true">&rarr;</span>
          </Link>
        </div>

        <ul className="space-y-4 self-center">
          {current.points.map((point) => (
            <li key={point} className="flex gap-3 text-base leading-7 text-slate-700">
              <span aria-hidden="true" className="mt-3 h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-500" />
              {point}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
