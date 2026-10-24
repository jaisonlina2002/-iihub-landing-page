'use client';

import Link from 'next/link';
import { useState, type KeyboardEvent } from 'react';

import { AUDIENCES } from './content';
import { Icon } from './icons';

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
        className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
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
            className={`min-h-[44px] shrink-0 cursor-pointer rounded-full border px-5 text-sm font-semibold transition-colors duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 ${
              active === i
                ? 'border-[#0B1020] bg-[#0B1020] text-white'
                : 'border-slate-300 bg-white text-slate-700 hover:border-slate-400 hover:bg-slate-50'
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
        className="mt-6 grid gap-8 rounded-3xl border border-slate-200 bg-white p-7 shadow-[0_30px_60px_-40px_rgba(11,16,32,0.35)] sm:p-10 lg:grid-cols-[1.1fr_1fr]"
      >
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-slate-500">
            {current.who}
          </p>
          <h3 className="font-heading mt-3 text-2xl font-semibold leading-tight tracking-tight text-[#0B1020] text-balance sm:text-3xl">
            {current.headline}
          </h3>
          <Link
            href={current.cta.href}
            className="mt-7 inline-flex min-h-[48px] cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#0B1020] px-6 text-sm font-semibold text-white shadow-[0_12px_24px_-12px_rgba(11,16,32,0.7)] transition-colors duration-200 hover:bg-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
          >
            {current.cta.label}
            <Icon name="arrow" className="h-4 w-4" />
          </Link>
        </div>

        <ul className="space-y-3">
          {current.points.map((point) => (
            <li
              key={point}
              className="flex items-start gap-3 rounded-2xl bg-[#FAF7F2] px-5 py-4 text-sm font-medium leading-6 text-slate-800"
            >
              <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#128807] text-white">
                <Icon name="check" className="h-3.5 w-3.5" />
              </span>
              {point}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
