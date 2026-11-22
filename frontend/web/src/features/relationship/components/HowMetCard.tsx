'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BadgeCheck,
  Briefcase,
  Check,
  GraduationCap,
  Loader2,
  PenLine,
  School,
  Send,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react';

import {
  HOW_MET_OTHER_MAX,
  type HowMetAnswer,
  type HowMetContext,
  type HowMetKind,
  type HowMetOption,
  type HowMetShown,
} from '@/features/relationship/api/network';

/** Most places listed under one answer; the best matches come first. */
const MAX_PLACES = 5;

const ICON: Record<HowMetKind, LucideIcon> = {
  work: Briefcase,
  college: GraduationCap,
  school: School,
  i2hub: Users,
  other: PenLine,
};

/** The sentence the receiver reads. */
const LINE_TEXT: Record<
  HowMetKind,
  (place: string | null, other: string | null) => string
> = {
  work: (place) => (place ? `Worked together at ${place}` : 'Worked together'),
  college: (place) =>
    place ? `Studied together at ${place}` : 'Studied together',
  school: (place) =>
    place ? `Went to school together at ${place}` : 'Went to school together',
  i2hub: () => 'Met on I2HUB',
  other: (_place, other) => other ?? 'Met somewhere else',
};

/**
 * The answer on a request in the list. The receiver also sees whether the place
 * is on their own profile; the sender never does.
 */
export function HowMetLine({
  howMet,
  sent = false,
}: {
  howMet: HowMetShown;
  sent?: boolean;
}) {
  const Icon = ICON[howMet.kind];
  const text = LINE_TEXT[howMet.kind](howMet.placeName, howMet.other);
  return (
    <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-ink">
      <span className="inline-flex min-w-0 items-center gap-1.5">
        <Icon
          className="h-3.5 w-3.5 shrink-0 text-primary"
          strokeWidth={2.2}
          aria-hidden="true"
        />
        <span className="break-words">
          {sent ? <span className="text-muted">You said: </span> : null}
          {text}
        </span>
      </span>
      {howMet.check === 'match' ? (
        <span className="inline-flex items-center gap-1 rounded-full bg-success-soft px-2 py-px text-[11px] font-semibold text-success">
          <BadgeCheck
            className="h-3 w-3"
            strokeWidth={2.4}
            aria-hidden="true"
          />
          On your profile too
        </span>
      ) : howMet.check === 'none' ? (
        <span className="rounded-full bg-surface-muted px-2 py-px text-[11px] font-semibold text-muted">
          Not on your profile
        </span>
      ) : null}
    </p>
  );
}

/** The first question: how. "work" and "study" then ask where. */
type Way = 'work' | 'study' | 'i2hub' | 'other';

const WAYS: Array<{ way: Way; title: string; hint: string; icon: LucideIcon }> =
  [
    {
      way: 'work',
      title: 'Worked together',
      hint: 'Same company',
      icon: Briefcase,
    },
    {
      way: 'study',
      title: 'Studied together',
      hint: 'Same college or school',
      icon: GraduationCap,
    },
    {
      way: 'i2hub',
      title: 'Met on I2HUB',
      hint: 'Posts, reviews or messages',
      icon: Users,
    },
    {
      way: 'other',
      title: 'Somewhere else',
      hint: 'An event, a friend…',
      icon: PenLine,
    },
  ];

/**
 * One colour per way, from the I2HUB palette (indigo, green, saffron, violet),
 * so each answer is told apart at a glance. Full class names, for Tailwind.
 */
const TONE: Record<
  Way,
  {
    tile: string;
    icon: string;
    iconOn: string;
    dot: string;
    row: string;
    text: string;
    ring: string;
  }
> = {
  work: {
    tile: 'border-primary bg-primary-soft/70 ring-1 ring-primary',
    icon: 'bg-primary-soft text-primary',
    iconOn: 'bg-primary text-white',
    dot: 'bg-primary',
    row: 'border-primary bg-primary-soft/50',
    text: 'text-primary',
    ring: 'border-primary',
  },
  study: {
    tile: 'border-emerald-600 bg-emerald-50 ring-1 ring-emerald-600',
    icon: 'bg-emerald-50 text-emerald-700',
    iconOn: 'bg-emerald-600 text-white',
    dot: 'bg-emerald-600',
    row: 'border-emerald-600 bg-emerald-50',
    text: 'text-emerald-700',
    ring: 'border-emerald-600',
  },
  i2hub: {
    tile: 'border-amber-500 bg-amber-50 ring-1 ring-amber-500',
    icon: 'bg-amber-50 text-amber-700',
    iconOn: 'bg-amber-500 text-white',
    dot: 'bg-amber-500',
    row: 'border-amber-500 bg-amber-50',
    text: 'text-amber-700',
    ring: 'border-amber-500',
  },
  other: {
    tile: 'border-violet-600 bg-violet-50 ring-1 ring-violet-600',
    icon: 'bg-violet-50 text-violet-700',
    iconOn: 'bg-violet-600 text-white',
    dot: 'bg-violet-600',
    row: 'border-violet-600 bg-violet-50',
    text: 'text-violet-700',
    ring: 'border-violet-600',
  },
};

const wayOfKind = (kind: HowMetKind): Way =>
  kind === 'work'
    ? 'work'
    : kind === 'college' || kind === 'school'
      ? 'study'
      : kind;

const wayOf = (option: HowMetOption): Way =>
  option.kind === 'work' ? 'work' : 'study';

function placeDetail(option: HowMetOption): string {
  const label =
    option.kind === 'work'
      ? 'Work'
      : option.kind === 'school'
        ? 'School'
        : 'College';
  return [label, option.years].filter(Boolean).join(' · ');
}

const FOCUS =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary';

/**
 * "How do you know {name}?" — the step before a connection request is sent.
 * Two questions: how (worked together, studied together, met on I2HUB,
 * somewhere else) and, for the first two, where — from the sender's own
 * profile. A place both were at is marked only when the other person's profile
 * is visible to the sender (the server decides). When there is a best match it
 * is picked already, so sending stays one tap; Skip sends with no answer.
 *
 * Opens as a centred modal, like Create post: the page behind is locked, Escape
 * or a click outside cancels, Tab stays inside, and focus returns to Connect.
 */
export default function HowMetCard({
  name,
  context,
  busy,
  error,
  onSend,
  onCancel,
}: {
  name: string;
  context: HowMetContext;
  busy: boolean;
  error: string | null;
  onSend: (answer?: HowMetAnswer) => void;
  onCancel: () => void;
}) {
  const id = useId();
  const firstName = name.trim().split(/\s+/)[0] || name;

  const work = context.options
    .filter((o) => o.kind === 'work')
    .slice(0, MAX_PLACES);
  const study = context.options
    .filter((o) => o.kind === 'college' || o.kind === 'school')
    .slice(0, MAX_PLACES);
  const placesFor = (way: Way) =>
    way === 'work' ? work : way === 'study' ? study : [];
  const ways = WAYS.filter((w) =>
    w.way === 'work'
      ? work.length > 0
      : w.way === 'study'
        ? study.length > 0
        : true
  );

  const recommended = context.options.find(
    (o) =>
      o.key === context.recommended && o.kind !== 'i2hub' && o.kind !== 'other'
  );
  const [way, setWay] = useState<Way | null>(
    recommended ? wayOf(recommended) : null
  );
  const [placeKey, setPlaceKey] = useState<string | null>(
    recommended?.key ?? null
  );
  const [other, setOther] = useState('');

  const places = way ? placesFor(way) : [];
  const place = places.find((p) => p.key === placeKey) ?? null;

  const chooseWay = (next: Way) => {
    setWay(next);
    const list = placesFor(next);
    if (list.some((p) => p.key === placeKey)) return;
    // One place, or one both were at: pick it; otherwise ask.
    const pick = list.length === 1 ? list[0] : list.find((p) => p.shared);
    setPlaceKey(pick?.key ?? null);
  };

  const answer: HowMetAnswer | null =
    way === 'i2hub'
      ? { kind: 'i2hub' }
      : way === 'other'
        ? other.trim()
          ? { kind: 'other', other: other.trim() }
          : null
        : place
          ? {
              kind: place.kind,
              placeId: place.placeId,
              placeName: place.placeName,
            }
          : null;

  const preview = answer
    ? LINE_TEXT[answer.kind](answer.placeName ?? null, answer.other ?? null)
    : null;
  const PreviewIcon = answer ? ICON[answer.kind] : null;
  const previewTone = answer ? TONE[wayOfKind(answer.kind)] : null;

  const panel = useRef<HTMLDivElement>(null);
  const cancel = useRef(onCancel);
  cancel.current = onCancel;
  const busyNow = useRef(busy);
  busyNow.current = busy;

  // Lock the page behind, close on Escape, keep Tab inside, give focus back.
  useEffect(() => {
    const opener = document.activeElement;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const first =
      panel.current?.querySelector<HTMLElement>(
        'input[type="radio"]:checked'
      ) ?? panel.current?.querySelector<HTMLElement>('input[type="radio"]');
    first?.focus({ preventScroll: true });

    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        // Only this modal closes: a drawer underneath (the profile drawer) keeps its own Escape.
        event.stopPropagation();
        if (!busyNow.current) cancel.current();
        return;
      }
      if (event.key !== 'Tab' || !panel.current) return;
      // The close button comes first and Send (or Skip) last; wrap between them.
      const items = Array.from(
        panel.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input[type="text"]'
        )
      );
      if (items.length === 0) return;
      const head = items[0]!;
      const tail = items[items.length - 1]!;
      if (event.shiftKey && document.activeElement === head) {
        event.preventDefault();
        tail.focus();
      } else if (!event.shiftKey && document.activeElement === tail) {
        event.preventDefault();
        head.focus();
      }
    }
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
      if (opener instanceof HTMLElement) opener.focus({ preventScroll: true });
    };
  }, []);

  return createPortal(
    <div
      className="motion-fade fixed inset-0 z-[80] flex items-end justify-center overflow-y-auto bg-[#1E1B4B]/60 p-3 backdrop-blur-sm sm:items-center sm:p-6"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onCancel();
      }}
      data-testid="how-met-modal"
    >
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        className="motion-reveal w-full max-w-md overflow-hidden rounded-2xl border border-line bg-white text-left shadow-2xl"
      >
        <header className="flex items-start justify-between gap-3 px-5 pt-5">
          <div className="min-w-0">
            <h2
              id={`${id}-title`}
              className="text-[17px] font-semibold leading-6 text-ink"
            >
              How do you know {firstName}?
            </h2>
            <p className="mt-0.5 text-[12.5px] text-muted">
              {firstName} sees your answer with the request.
            </p>
          </div>
          <button
            type="button"
            aria-label="Cancel"
            onClick={onCancel}
            disabled={busy}
            className={`-mr-1.5 -mt-0.5 inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted transition-colors hover:bg-surface-muted hover:text-ink disabled:cursor-not-allowed ${FOCUS}`}
          >
            <X className="h-4 w-4" strokeWidth={2.2} aria-hidden="true" />
          </button>
        </header>

        {/* 1. How */}
        <div
          role="radiogroup"
          aria-labelledby={`${id}-title`}
          className="grid grid-cols-2 gap-2 px-5 pt-4"
        >
          {ways.map((item) => {
            const checked = way === item.way;
            const Icon = item.icon;
            return (
              <label
                key={item.way}
                className={`relative flex cursor-pointer flex-col gap-2 rounded-xl border p-3 transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-primary ${
                  checked
                    ? TONE[item.way].tile
                    : 'border-line hover:border-line-strong hover:bg-surface-muted'
                }`}
              >
                <input
                  type="radio"
                  name={`${id}-way`}
                  value={item.way}
                  checked={checked}
                  onChange={() => chooseWay(item.way)}
                  className="sr-only"
                />
                <span
                  aria-hidden="true"
                  className={`flex h-8 w-8 items-center justify-center rounded-lg ${checked ? TONE[item.way].iconOn : TONE[item.way].icon}`}
                >
                  <Icon className="h-4 w-4" strokeWidth={2.1} />
                </span>
                <span>
                  <span className="block text-[13px] font-semibold leading-5 text-ink">
                    {item.title}
                  </span>
                  <span className="block text-[11.5px] leading-4 text-muted">
                    {item.hint}
                  </span>
                </span>
                {checked ? (
                  <span
                    aria-hidden="true"
                    className={`absolute right-2.5 top-2.5 flex h-4 w-4 items-center justify-center rounded-full text-white ${TONE[item.way].dot}`}
                  >
                    <Check className="h-3 w-3" strokeWidth={3} />
                  </span>
                ) : null}
              </label>
            );
          })}
        </div>

        {/* 2. Where (worked or studied together), or in a few words (somewhere else) */}
        {way === 'work' || way === 'study' ? (
          <fieldset key={way} className="motion-reveal px-5 pt-4">
            <legend className="mb-2 text-[12px] font-semibold text-ink">
              {way === 'work'
                ? 'Where did you work together?'
                : 'Where did you study together?'}
            </legend>
            <div className="flex flex-col gap-1.5">
              {places.map((option) => {
                const checked = placeKey === option.key;
                const Icon = ICON[option.kind];
                return (
                  <label
                    key={option.key}
                    className={`flex min-h-[48px] cursor-pointer items-center gap-3 rounded-xl border px-3 py-2 transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-primary ${
                      checked
                        ? TONE[way].row
                        : 'border-line hover:border-line-strong hover:bg-surface-muted'
                    }`}
                  >
                    <input
                      type="radio"
                      name={`${id}-place`}
                      value={option.key}
                      checked={checked}
                      onChange={() => setPlaceKey(option.key)}
                      className="sr-only"
                    />
                    <Icon
                      className={`h-4 w-4 shrink-0 ${TONE[way].text}`}
                      strokeWidth={2}
                      aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-semibold text-ink">
                        {option.placeName}
                      </span>
                      <span className="block truncate text-[11.5px] text-muted">
                        {option.shared ? (
                          <span className="font-semibold text-success">
                            {firstName} was there too
                            {option.together ? ` · ${option.together}` : ''}
                          </span>
                        ) : (
                          placeDetail(option)
                        )}
                      </span>
                    </span>
                    <span
                      aria-hidden="true"
                      className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2 ${checked ? TONE[way].ring : 'border-line-strong'}`}
                    >
                      {checked ? (
                        <span
                          className={`h-2 w-2 rounded-full ${TONE[way].dot}`}
                        />
                      ) : null}
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>
        ) : way === 'other' ? (
          <div className="motion-reveal px-5 pt-4">
            <label
              htmlFor={`${id}-other`}
              className="mb-2 block text-[12px] font-semibold text-ink"
            >
              Where did you meet?
            </label>
            <div className="relative">
              <input
                id={`${id}-other`}
                type="text"
                autoFocus
                value={other}
                maxLength={HOW_MET_OTHER_MAX}
                onChange={(e) => setOther(e.target.value)}
                placeholder="Hackathon in Chennai"
                className="w-full rounded-xl border border-line bg-white py-2.5 pl-3 pr-16 text-[13px] text-ink outline-none placeholder:text-muted focus:border-violet-600 focus:ring-2 focus:ring-violet-600/25"
              />
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11px] tabular-nums text-muted">
                {other.length}/{HOW_MET_OTHER_MAX}
              </span>
            </div>
          </div>
        ) : null}

        {/* What the other person will read. */}
        {PreviewIcon && preview ? (
          <div
            aria-live="polite"
            className="motion-reveal mx-5 mt-4 flex items-center gap-2.5 rounded-xl bg-surface-muted px-3 py-2.5"
          >
            <span
              aria-hidden="true"
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${previewTone?.iconOn ?? ''}`}
            >
              <PreviewIcon className="h-4 w-4" strokeWidth={2.2} />
            </span>
            <span className="min-w-0">
              <span className="block text-[11px] text-muted">
                {firstName} will see
              </span>
              <span className="block break-words text-[13px] font-semibold text-ink">
                {preview}
              </span>
            </span>
          </div>
        ) : null}

        {error ? (
          <p
            role="alert"
            className="mx-5 mt-3 text-[12px] font-medium text-danger"
          >
            {error}
          </p>
        ) : null}

        <footer className="mt-5 flex items-center justify-between gap-2 border-t border-line px-5 py-3.5">
          <button
            type="button"
            onClick={() => onSend()}
            disabled={busy}
            className={`min-h-[36px] cursor-pointer rounded-lg px-1 text-[13px] font-semibold text-muted hover:text-ink disabled:cursor-not-allowed ${FOCUS}`}
          >
            Skip
          </button>
          <button
            type="button"
            onClick={() => answer && onSend(answer)}
            disabled={busy || !answer}
            className={`inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-full bg-primary px-5 text-[13px] font-semibold text-white transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50 ${FOCUS}`}
          >
            {busy ? (
              <Loader2
                className="h-3.5 w-3.5 motion-safe:animate-spin"
                aria-hidden="true"
              />
            ) : (
              <Send
                className="h-3.5 w-3.5"
                strokeWidth={2.2}
                aria-hidden="true"
              />
            )}
            Send request
          </button>
        </footer>
      </div>
    </div>,
    document.body
  );
}
