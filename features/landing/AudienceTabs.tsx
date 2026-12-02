'use client';

import { useState, type KeyboardEvent } from 'react';

import { BASE_PATH } from '@/shared/utils/basePath';

import AudienceLottie from './AudienceLottie';
import { AUDIENCES } from './content';
import PreviewButton from './PreviewButton';

type AudienceId = (typeof AUDIENCES)[number]['id'];
type AudienceMedia =
  | { kind: 'lottie'; src: string; alt: string }
  | { kind: 'image'; src: string; alt: string };

const AUDIENCE_MEDIA: Record<AudienceId, AudienceMedia> = {
  students: {
    kind: 'lottie',
    src: `${BASE_PATH}/animations/audience/students-researchers.json`,
    alt: 'Students and researchers sharing thoughts and ideas',
  },
  mentors: {
    kind: 'lottie',
    src: `${BASE_PATH}/animations/audience/mentors-experts.json`,
    alt: 'Mentors and experts discussing a project',
  },
  institutions: {
    kind: 'lottie',
    src: `${BASE_PATH}/animations/audience/institutions-labs.json`,
    alt: 'Institutions and labs celebrating success',
  },
  sponsors: {
    kind: 'lottie',
    src: `${BASE_PATH}/animations/audience/sponsors-recruiters.json`,
    alt: 'Sponsors and recruiters discovering career opportunities',
  },
};

export default function AudienceTabs() {
  const [active, setActive] = useState(0);
  const current = AUDIENCES[active];
  const media = AUDIENCE_MEDIA[current.id];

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
    <div className="grid min-w-0 grid-cols-1 gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-stretch lg:gap-14">
      <div
        className={`relative min-w-0 min-h-[18rem] sm:min-h-[24rem] lg:min-h-[32rem] ${
          media.kind === 'image'
            ? 'overflow-hidden rounded-3xl border border-slate-200 bg-white'
            : 'bg-transparent'
        }`}
      >
        <div
          key={current.id}
          className="lp-swap absolute inset-0 motion-reduce:animate-none"
        >
          {media.kind === 'lottie' ? (
            <AudienceLottie path={media.src} label={media.alt} />
          ) : (
            <>
              <img
                src={media.src}
                alt={media.alt}
                className="h-full w-full object-cover"
                loading="lazy"
                decoding="async"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-slate-950/18 via-transparent to-transparent"
              />
            </>
          )}
        </div>
      </div>

      <div className="flex min-w-0 flex-col justify-center">
        <div
          role="tablist"
          aria-label="Choose who you are"
          className="flex w-full max-w-full min-w-0 items-stretch gap-px border-b border-slate-200 sm:gap-2 lg:gap-4"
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
              className={`-mb-px flex min-h-[44px] min-w-0 flex-1 basis-0 cursor-pointer items-center justify-center whitespace-normal break-words border-b-2 px-0 pb-3 pt-2 text-center text-xs font-semibold leading-snug text-balance transition-colors duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-indigo-600 motion-reduce:transition-none sm:px-1 sm:text-sm ${
                active === i
                  ? 'border-indigo-600 text-indigo-700'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              {a.tab}
            </button>
          ))}
        </div>

        <div
          key={current.id}
          role="tabpanel"
          id={`audience-panel-${current.id}`}
          aria-labelledby={`audience-tab-${current.id}`}
          className="lp-swap pt-8 motion-reduce:animate-none"
        >
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">{current.who}</p>
          <h3 className="font-heading mt-3 text-3xl font-semibold leading-tight tracking-tight text-slate-900 text-balance sm:text-4xl">
            {current.headline}
          </h3>
          <ul className="mt-6 space-y-4">
            {current.points.map((point) => (
              <li key={point} className="flex gap-3 text-base leading-7 text-slate-700">
                <span aria-hidden="true" className="mt-3 h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-500" />
                {point}
              </li>
            ))}
          </ul>
          <PreviewButton
            className="mt-8 inline-flex min-h-[48px] cursor-pointer items-center justify-center gap-2 rounded-xl bg-indigo-600 px-6 text-base font-semibold text-white shadow-lg shadow-indigo-600/25 transition-colors duration-200 hover:bg-indigo-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 motion-reduce:transition-none"
          >
            {current.cta.label}
            <span aria-hidden="true">&rarr;</span>
          </PreviewButton>
        </div>
      </div>
    </div>
  );
}
