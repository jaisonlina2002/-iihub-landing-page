'use client';

import { useId, useState } from 'react';
import { BadgeCheck, Briefcase, GraduationCap, Loader2, PenLine, School, Users, type LucideIcon } from 'lucide-react';

import {
  HOW_MET_OTHER_MAX,
  type HowMetAnswer,
  type HowMetContext,
  type HowMetKind,
  type HowMetOption,
  type HowMetShown,
} from '@/lib/api/network';

/** Places shown before "Met on I2HUB" and "Other"; the best matches come first. */
const MAX_PLACES = 4;

const ICON: Record<HowMetKind, LucideIcon> = {
  work: Briefcase,
  college: GraduationCap,
  school: School,
  i2hub: Users,
  other: PenLine,
};

const KIND_LABEL: Record<HowMetKind, string> = {
  work: 'Work',
  college: 'College',
  school: 'School',
  i2hub: '',
  other: '',
};

function title(option: HowMetOption): string {
  if (option.kind === 'i2hub') return 'Met on I2HUB';
  if (option.kind === 'other') return 'Other';
  return option.placeName ?? KIND_LABEL[option.kind];
}

function detail(option: HowMetOption): string | null {
  if (option.kind === 'i2hub') return 'Posts, reviews or messages here';
  if (option.kind === 'other') return 'Say where you met';
  if (option.shared && option.together) return `You were both there · ${option.together}`;
  if (option.shared) return 'You were both there';
  return [KIND_LABEL[option.kind], option.years].filter(Boolean).join(' · ');
}

const LINE_TEXT: Record<HowMetKind, (place: string | null, other: string | null) => string> = {
  work: (place) => `Worked at ${place ?? 'the same place'}`,
  college: (place) => `Studied at ${place ?? 'the same college'}`,
  school: (place) => `Went to ${place ?? 'the same school'}`,
  i2hub: () => 'Met on I2HUB',
  other: (_place, other) => other ?? 'Other',
};

/**
 * The answer on a request in the list. The receiver also sees whether the place
 * is on their own profile; the sender never does.
 */
export function HowMetLine({ howMet, sent = false }: { howMet: HowMetShown; sent?: boolean }) {
  const Icon = ICON[howMet.kind];
  const text = LINE_TEXT[howMet.kind](howMet.placeName, howMet.other);
  return (
    <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-ink">
      <span className="inline-flex min-w-0 items-center gap-1.5">
        <Icon className="h-3.5 w-3.5 shrink-0 text-primary" strokeWidth={2.2} aria-hidden="true" />
        <span className="break-words">
          {sent ? <span className="text-muted">You said: </span> : null}
          {text}
        </span>
      </span>
      {howMet.check === 'match' ? (
        <span className="inline-flex items-center gap-1 rounded-full bg-success-soft px-2 py-px text-[11px] font-semibold text-success">
          <BadgeCheck className="h-3 w-3" strokeWidth={2.4} aria-hidden="true" />
          On your profile too
        </span>
      ) : howMet.check === 'none' ? (
        <span className="rounded-full bg-surface-muted px-2 py-px text-[11px] font-semibold text-muted">Not on your profile</span>
      ) : null}
    </p>
  );
}

/**
 * "How do you know {name}?" — the step before a connection request is sent.
 * The options come from the server (the person's own profile, plus shared places
 * only when the other person's profile is visible to them). The best match is
 * picked already, so sending stays one tap. The answer is optional.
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
  const places = context.options.filter((o) => o.kind !== 'i2hub' && o.kind !== 'other').slice(0, MAX_PLACES);
  const extras = context.options.filter((o) => o.kind === 'i2hub' || o.kind === 'other');
  const options = [...places, ...extras];
  const [selected, setSelected] = useState<string | null>(context.recommended);
  const [other, setOther] = useState('');

  const choice = options.find((o) => o.key === selected) ?? null;
  const needsText = choice?.kind === 'other' && other.trim() === '';

  const send = () => {
    if (!choice) return onSend();
    if (choice.kind === 'other') return onSend({ kind: 'other', other: other.trim() });
    if (choice.kind === 'i2hub') return onSend({ kind: 'i2hub' });
    return onSend({ kind: choice.kind, placeId: choice.placeId, placeName: choice.placeName });
  };

  return (
    <section
      aria-labelledby={`${id}-title`}
      className="motion-reveal w-full max-w-sm rounded-2xl border border-line bg-white p-3.5 shadow-[0_10px_28px_-14px_rgba(15,23,42,0.28)]"
    >
      <h3 id={`${id}-title`} className="text-[14px] font-semibold text-ink">
        How do you know {firstName}?
      </h3>
      <p className="mt-0.5 text-[12px] text-muted">{firstName} sees this with your request.</p>

      <div role="radiogroup" aria-labelledby={`${id}-title`} className="mt-3 flex flex-col gap-1.5">
        {options.map((option) => {
          const Icon = ICON[option.kind];
          const checked = selected === option.key;
          const sub = detail(option);
          return (
            <label
              key={option.key}
              className={`group flex min-h-[52px] cursor-pointer items-center gap-3 rounded-xl border px-3 py-2 transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-primary ${
                checked ? 'border-primary bg-primary-soft/60' : 'border-line hover:border-primary/40 hover:bg-surface-muted'
              }`}
            >
              <input
                type="radio"
                name={`${id}-how`}
                value={option.key}
                checked={checked}
                onChange={() => setSelected(option.key)}
                className="sr-only"
              />
              <span
                aria-hidden="true"
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${checked ? 'bg-primary text-white' : 'bg-primary-soft text-primary'}`}
              >
                <Icon className="h-4 w-4" strokeWidth={2} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className="truncate text-[13px] font-semibold text-ink">{title(option)}</span>
                  {option.key === context.recommended ? (
                    <span className="rounded-full bg-success-soft px-1.5 py-px text-[10.5px] font-semibold text-success">Best match</span>
                  ) : null}
                </span>
                {sub ? <span className="block truncate text-[12px] text-muted">{sub}</span> : null}
              </span>
              <span
                aria-hidden="true"
                className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2 ${checked ? 'border-primary' : 'border-line-strong'}`}
              >
                {checked ? <span className="h-2 w-2 rounded-full bg-primary" /> : null}
              </span>
            </label>
          );
        })}
      </div>

      {choice?.kind === 'other' ? (
        <div className="motion-reveal mt-2">
          <label htmlFor={`${id}-other`} className="sr-only">
            Where you met {firstName}
          </label>
          <input
            id={`${id}-other`}
            type="text"
            autoFocus
            value={other}
            maxLength={HOW_MET_OTHER_MAX}
            onChange={(e) => setOther(e.target.value)}
            placeholder="Where you met"
            className="w-full rounded-xl border border-line bg-white px-3 py-2 text-[13px] text-ink outline-none placeholder:text-muted focus:border-primary focus:ring-2 focus:ring-primary/30"
          />
          <p className="mt-1 text-right text-[11px] tabular-nums text-muted">
            {other.length}/{HOW_MET_OTHER_MAX}
          </p>
        </div>
      ) : null}

      {error ? (
        <p role="alert" className="mt-2 text-[12px] font-medium text-danger">
          {error}
        </p>
      ) : null}

      <div className="mt-3 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => onSend()}
          disabled={busy}
          className="min-h-[36px] cursor-pointer rounded-lg px-1 text-[12px] font-semibold text-muted hover:text-ink disabled:cursor-not-allowed"
        >
          Skip
        </button>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="min-h-[36px] cursor-pointer rounded-full border border-line-strong bg-white px-3.5 text-[12px] font-semibold text-ink hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-60"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={send}
            disabled={busy || needsText}
            className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-full bg-primary px-4 text-[12px] font-semibold text-white hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-60"
          >
            {busy ? <Loader2 className="h-3.5 w-3.5 motion-safe:animate-spin" aria-hidden="true" /> : null}
            Send request
          </button>
        </div>
      </div>
    </section>
  );
}
