'use client';

import Link from 'next/link';
import { useState, type KeyboardEvent } from 'react';

import { AUDIENCES } from './content';

/**
 * "I am a..." switcher (FRD 2.2). One tab per user class; the panel shows what
 * that class does on IIHub and sends them to the right sign-up. Standard tabs
 * pattern: arrow keys move between tabs, only the active panel is rendered.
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
        className="flex gap-8 overflow-x-auto border-b border-[#101318]/15 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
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
            className={`-mb-px min-h-[44px] shrink-0 cursor-pointer whitespace-nowrap border-b-2 pb-3 pt-2 text-[15px] font-semibold transition-colors duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#101318] ${
              active === i
                ? 'border-[#101318] text-[#101318]'
                : 'border-transparent text-[#5A6070] hover:text-[#101318]'
            }`}
          >
            {a.tab}
          </button>
        ))}
      </div>

      <div
        role="tabpanel"
        id={`audience-panel-${current.id}`}
        aria-labelledby={`audience-tab-${current.id}`}
        className="grid gap-10 pt-12 lg:grid-cols-[1.1fr_1fr] lg:gap-16"
      >
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#5A6070]">
            {current.who}
          </p>
          <h3 className="font-display mt-4 text-4xl leading-[1.05] tracking-[-0.01em] text-[#101318] text-balance sm:text-5xl">
            {current.headline}
          </h3>
          <Link
            href={current.cta.href}
            className="mt-8 inline-flex min-h-[48px] cursor-pointer items-center justify-center gap-2 rounded-lg bg-[#101318] px-6 text-sm font-semibold text-white transition-colors duration-200 hover:bg-[#262B35] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#101318]"
          >
            {current.cta.label}
            <span aria-hidden="true">&rarr;</span>
          </Link>
        </div>

        <ul className="divide-y divide-[#101318]/12 border-y border-[#101318]/12">
          {current.points.map((point) => (
            <li key={point} className="flex gap-4 py-5 text-base leading-7 text-[#101318]">
              <span aria-hidden="true" className="mt-3 h-px w-5 shrink-0 bg-[#B45F06]" />
              {point}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
