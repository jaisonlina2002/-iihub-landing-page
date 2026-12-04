'use client';

import { useCallback, useEffect, useState, type KeyboardEvent } from 'react';
import { ArrowRight } from 'lucide-react';

import { BASE_PATH } from '@/shared/utils/basePath';

import AudienceLottie from './AudienceLottie';
import { AUDIENCES } from './content';
import GlassButton from './GlassButton';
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
  const [selection, setSelection] = useState<{ active: number; previous: number | null }>({
    active: 0,
    previous: null,
  });
  const { active, previous } = selection;
  const [mediaTransition, setMediaTransition] = useState<{
    current: AudienceId;
    previous: AudienceId | null;
  }>({ current: AUDIENCES[0].id, previous: null });
  const [readyMedia, setReadyMedia] = useState<Partial<Record<AudienceId, boolean>>>({});
  const markReady = useCallback((id: string) => {
    if (id in AUDIENCE_MEDIA) {
      setReadyMedia((current) => ({ ...current, [id]: true }));
    }
  }, []);

  useEffect(() => {
    const id = AUDIENCES[active].id;
    if (readyMedia[id]) {
      setMediaTransition((current) =>
        current.current === id ? current : { current: id, previous: current.current },
      );
    }
  }, [active, readyMedia]);

  function selectTab(index: number) {
    setSelection((current) =>
      current.active === index ? current : { active: index, previous: current.active },
    );
  }

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let next = index;
    if (event.key === 'ArrowRight') next = (index + 1) % AUDIENCES.length;
    else if (event.key === 'ArrowLeft') next = (index - 1 + AUDIENCES.length) % AUDIENCES.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = AUDIENCES.length - 1;
    else return;
    event.preventDefault();
    selectTab(next);
    document.getElementById(`audience-tab-${AUDIENCES[next].id}`)?.focus();
  }

  return (
    <div className="grid min-w-0 grid-cols-1 gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-stretch lg:gap-14">
      <div
        className={`ihub-who-enter ihub-who-media relative min-w-0 min-h-[18rem] sm:min-h-[24rem] lg:min-h-[32rem] ${
          AUDIENCE_MEDIA[AUDIENCES[active].id].kind === 'image'
            ? 'overflow-hidden rounded-3xl border border-slate-200 bg-white'
            : 'bg-transparent'
        }`}
      >
        {AUDIENCES.map(({ id }) => {
          const media = AUDIENCE_MEDIA[id];
          return (
            <div
              key={id}
              className="ihub-audience-media absolute inset-0"
              data-active={id === mediaTransition.current}
              data-previous={id === mediaTransition.previous}
              aria-hidden={id !== AUDIENCES[active].id}
            >
              {media.kind === 'lottie' ? (
                <AudienceLottie id={id} path={media.src} label={media.alt} active={id === mediaTransition.current} onReady={markReady} />
              ) : (
                <>
                  <img
                    src={media.src}
                    alt={media.alt}
                    className="h-full w-full object-cover"
                    loading="lazy"
                    decoding="async"
                    onLoad={() => markReady(id)}
                  />
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 bg-gradient-to-t from-slate-950/18 via-transparent to-transparent"
                  />
                </>
              )}
            </div>
          );
        })}
      </div>

      <div className="flex min-w-0 flex-col justify-center">
        <div
          role="tablist"
          aria-label="Choose who you are"
          className="ihub-who-enter ihub-who-tabs flex w-full max-w-full min-w-0 items-stretch gap-px border-b border-slate-200 sm:gap-2 lg:gap-4"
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
              onClick={() => selectTab(i)}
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

        <div className="ihub-who-enter ihub-who-panels grid min-w-0">
          {AUDIENCES.map((audience, index) => (
            <div
              key={audience.id}
              role="tabpanel"
              id={`audience-panel-${audience.id}`}
              aria-labelledby={`audience-tab-${audience.id}`}
              aria-hidden={active !== index}
              inert={active !== index}
              data-active={active === index}
              data-previous={previous === index}
              className="ihub-audience-panel pt-8"
            >
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">{audience.who}</p>
              <h3 className="font-heading mt-3 text-3xl font-semibold leading-tight tracking-tight text-slate-900 text-balance sm:text-4xl">
                {audience.headline}
              </h3>
              <ul className="mt-6 space-y-4">
                {audience.points.map((point) => (
                  <li key={point} className="flex gap-3 text-base leading-7 text-slate-700">
                    <span aria-hidden="true" className="mt-3 h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-500" />
                    {point}
                  </li>
                ))}
              </ul>
              {audience.cta.label === 'Create your account' ? (
                <GlassButton
                  className="mt-8 min-h-[48px] text-base font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
                  icon={<ArrowRight />}
                >
                  {audience.cta.label}
                </GlassButton>
              ) : (
                <PreviewButton
                  className="mt-8 inline-flex min-h-[48px] cursor-pointer items-center justify-center gap-2 rounded-xl bg-indigo-600 px-6 text-base font-semibold text-white shadow-lg shadow-indigo-600/25 transition-colors duration-200 hover:bg-indigo-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 motion-reduce:transition-none"
                >
                  {audience.cta.label}
                  <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                </PreviewButton>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
