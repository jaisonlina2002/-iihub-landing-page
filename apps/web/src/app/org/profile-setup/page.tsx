'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { LogoMark } from '@/components/auth/LoginView';
import { MESH_BG, MeshOrbs } from '@/components/auth/MeshBackground';
import {
  OrgProfileError,
  SIZE_BANDS,
  getOrgProfile,
  saveOrgProfile,
  type OrgProfileFields,
  type OrgProfileView,
} from '@/lib/api/orgProfile';
import { orgPreview } from '@/lib/org/preview';
import BrandName from '@/components/auth/BrandName';

/**
 * Complete your profile, for an organisation or institute admin.
 *
 * The same guided, three-step shape as the individual's setup, but with its own
 * steps and a preview of the organisation's public page. The fields depend on
 * whether the account is a company or an institute. Everything is optional;
 * every save sends the whole form, so a step can be saved and left at any time.
 */

type Draft = Record<keyof OrgProfileFields, string>;

const EMPTY: Draft = {
  about: '',
  city: '',
  website: '',
  linkedinUrl: '',
  contactEmail: '',
  tagline: '',
  industry: '',
  sizeBand: '',
  foundedYear: '',
  address: '',
  state: '',
  establishedYear: '',
  accreditation: '',
};

const FIELD_LABELS: Record<string, string> = {
  about: 'About',
  city: 'City',
  website: 'Website',
  industry: 'Industry',
  sizeBand: 'Company size',
  state: 'State',
};

const toDraft = (profile: OrgProfileFields): Draft => {
  const draft = { ...EMPTY };
  for (const key of Object.keys(EMPTY) as (keyof OrgProfileFields)[]) {
    const value = profile[key];
    draft[key] = value === null || value === undefined ? '' : String(value);
  }
  return draft;
};

/** Only the fields that belong to this kind, so the server never refuses one. */
const FIELDS_BY_KIND = {
  organization: [
    'about', 'city', 'website', 'linkedinUrl', 'contactEmail',
    'tagline', 'industry', 'sizeBand', 'foundedYear', 'address',
  ],
  institution: [
    'about', 'city', 'website', 'linkedinUrl', 'contactEmail',
    'state', 'establishedYear', 'accreditation',
  ],
} as const;

const NUMBER_FIELDS = new Set(['foundedYear', 'establishedYear']);

function toPayload(kind: OrgProfileView['kind'], draft: Draft) {
  const payload: Record<string, string | number | null> = {};
  for (const key of FIELDS_BY_KIND[kind]) {
    const value = draft[key].trim();
    if (NUMBER_FIELDS.has(key)) payload[key] = value === '' ? null : Number(value);
    else payload[key] = value; // an empty string clears the field
  }
  return payload;
}

const STEP_TITLES = ['About', 'Details', 'Links and contact'];
const STEP_KEY = 'i2hub.orgSetup.step';

const STATUS_NOTE: Record<string, { text: string; tone: string }> = {
  pending_approval: {
    text: 'Your organisation is waiting for approval.',
    tone: 'border-amber-200 bg-amber-50 text-amber-900',
  },
  rejected: {
    text: 'Your organisation was not approved.',
    tone: 'border-rose-200 bg-rose-50 text-rose-800',
  },
  suspended: {
    text: 'Your organisation is suspended.',
    tone: 'border-rose-200 bg-rose-50 text-rose-800',
  },
};

const SLIDE_CSS = `
@keyframes os-in-fwd { from { opacity: 0; transform: translateX(28px); } to { opacity: 1; transform: none; } }
@keyframes os-in-back { from { opacity: 0; transform: translateX(-28px); } to { opacity: 1; transform: none; } }
.os-fwd { animation: os-in-fwd 0.3s ease-out both; }
.os-back { animation: os-in-back 0.3s ease-out both; }
.os-root button:not(:disabled), .os-root label { cursor: pointer; }
@media (prefers-reduced-motion: reduce) { .os-fwd, .os-back { animation: none; } }
`;

const inputClass =
  'w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 shadow-sm placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/30';
const ghostButton =
  'h-10 rounded-xl border border-slate-300 bg-white px-4 sm:h-11 sm:px-5 text-sm font-semibold text-slate-700 transition duration-200 hover:bg-slate-50 focus:outline-none focus-visible:ring-4 focus-visible:ring-indigo-500/30 disabled:opacity-50';
const primaryButton =
  'flex h-10 items-center gap-2 rounded-xl bg-indigo-600 px-5 sm:h-11 sm:px-6 text-sm font-semibold text-white shadow-md shadow-indigo-600/25 transition duration-200 hover:bg-indigo-700 focus:outline-none focus-visible:ring-4 focus-visible:ring-indigo-500/40 disabled:opacity-60';

function rememberStep(step: number | null) {
  try {
    if (step === null) window.localStorage.removeItem(STEP_KEY);
    else window.localStorage.setItem(STEP_KEY, String(step));
  } catch {
    // Storage blocked: the saved answers still load, from step 1.
  }
}

const ICON_PATHS = {
  pin: 'M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  globe: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c2.5 2.7 3.8 5.7 3.8 9S14.5 18.3 12 21c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3z',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3A4 4 0 0 0 11 18.700l1-1',
  mail: 'M4 6h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1zm0 1 8 6 8-6',
  image: 'M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zm0 11 5-5 4 4 3-3 5 5M8.500 9.500h.01',
  users: 'M16 20v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1M9.500 11a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7zM21 20v-1a4 4 0 0 0-3-3.900M16 4.100a3.500 3.500 0 0 1 0 6.800',
  calendar: 'M4 7h16a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1zM3 11h18M8 3v4M16 3v4',
  check: 'M5 12.500l4.500 4.500L19 7.500',
} as const;

function Icon({ name, className = 'h-4 w-4' }: { name: keyof typeof ICON_PATHS; className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d={ICON_PATHS[name]} />
    </svg>
  );
}

function Field({
  id,
  label,
  hint,
  counter,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  /** "12/300": how much of the limit is used. */
  counter?: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="block text-sm font-semibold text-slate-700">
          {label}
        </label>
        {counter ? <span className="text-xs tabular-nums text-slate-400">{counter}</span> : null}
      </div>
      {children}
      {hint ? <p className="mt-1 text-xs text-slate-500">{hint}</p> : null}
    </div>
  );
}

/** An input with a small icon inside its left edge. */
function IconInput({
  icon,
  className = '',
  ...props
}: { icon: keyof typeof ICON_PATHS } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400">
        <Icon name={icon} />
      </span>
      <input {...props} className={`${inputClass} pl-10 ${className}`} />
    </div>
  );
}

/** Company size as selectable chips; pressing the chosen one again clears it. */
function SizeChips({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <div role="radiogroup" aria-label="Company size" className="flex flex-wrap gap-2">
      {SIZE_BANDS.map((band) => {
        const on = band === value;
        return (
          <button
            key={band}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(on ? '' : band)}
            className={`rounded-full border px-3.5 py-1.5 text-sm font-semibold transition focus:outline-none focus-visible:ring-4 focus-visible:ring-indigo-500/30 ${
              on
                ? 'border-indigo-600 bg-indigo-600 text-white shadow-sm shadow-indigo-600/25'
                : 'border-slate-300 bg-white text-slate-700 hover:border-indigo-300 hover:bg-indigo-50'
            }`}
          >
            {band}
          </button>
        );
      })}
    </div>
  );
}

function ComingSoon() {
  return (
    <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-slate-500">
      Coming soon
    </span>
  );
}

export default function OrgProfileSetupPage() {
  const router = useRouter();
  const [view, setView] = useState<OrgProfileView | null>(null);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [loadError, setLoadError] = useState<OrgProfileError | null>(null);
  const [step, setStep] = useState(1);
  const [direction, setDirection] = useState<'fwd' | 'back'>('fwd');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  // True only for the development design preview: nothing is saved.
  const previewMode = useRef(false);

  useEffect(() => {
    let cancelled = false;

    const sample = orgPreview(window.location.search);
    if (sample) {
      previewMode.current = true;
      setView(sample);
      setDraft(toDraft(sample.profile));
      const wanted = Number(new URLSearchParams(window.location.search).get('step'));
      if (wanted >= 1 && wanted <= 3) setStep(wanted);
      return;
    }

    getOrgProfile()
      .then((data) => {
        if (cancelled) return;
        setView(data);
        setDraft(toDraft(data.profile));
        try {
          const last = Number(window.localStorage.getItem(STEP_KEY));
          if (last >= 1 && last <= 3) setStep(last);
        } catch {
          // Storage blocked: stay on step 1.
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setLoadError(
            error instanceof OrgProfileError
              ? error
              : new OrgProfileError('Something went wrong. Please try again.'),
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  function set(key: keyof Draft, value: string) {
    setDraft((current) => ({ ...current, [key]: value }));
    setSaved(false);
    setSaveError(null);
  }

  // Saves the whole form. Returns true when it worked.
  async function save(): Promise<boolean> {
    if (!view || saving) return false;
    if (previewMode.current) return true;
    setSaving(true);
    setSaveError(null);
    try {
      const next = await saveOrgProfile(toPayload(view.kind, draft));
      setView(next);
      setDraft(toDraft(next.profile));
      return true;
    } catch (error) {
      setSaveError(
        error instanceof OrgProfileError
          ? error.message
          : 'Something went wrong. Please try again.',
      );
      return false;
    } finally {
      setSaving(false);
    }
  }

  function moveTo(next: number) {
    setDirection(next > step ? 'fwd' : 'back');
    setStep(next);
    setSaved(false);
    setSaveError(null);
    rememberStep(next);
  }

  async function saveAndStay() {
    if (!(await save())) return;
    rememberStep(step);
    setSaved(true);
  }

  async function goNext() {
    if (!(await save())) return;
    moveTo(Math.min(3, step + 1));
  }

  async function finish() {
    if (!(await save())) return;
    rememberStep(null);
    if (!previewMode.current) router.push('/org/dashboard');
    else setSaved(true);
  }

  const page = (children: React.ReactNode) => (
    <main
      className={`os-root relative flex min-h-dvh w-full flex-col overflow-clip lg:h-dvh lg:overflow-hidden ${MESH_BG} px-0 py-0 sm:px-8 sm:py-5`}
    >
      <MeshOrbs />
      <style>{SLIDE_CSS}</style>
      {children}
    </main>
  );

  if (loadError) {
    return page(
      <section className="relative m-auto w-full max-w-md space-y-4 rounded-3xl bg-white p-6 text-center shadow-xl ring-1 ring-slate-900/5">
        <p role="alert" className="text-sm font-medium text-rose-700">
          {loadError.message}
        </p>
        <Link
          href="/org/login"
          className="inline-block rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
        >
          Organisation sign in
        </Link>
      </section>,
    );
  }

  if (!view) {
    return page(<p className="relative m-auto text-sm text-slate-500">Loading…</p>);
  }

  const isOrg = view.kind === 'organization';
  const note = STATUS_NOTE[view.status];
  const { percent, missing } = view.completeness;
  const facts = [draft.city, isOrg ? draft.industry : draft.state].filter((v) => v.trim() !== '');
  const chips = [
    isOrg && draft.sizeBand ? { icon: 'users' as const, text: `${draft.sizeBand} people` } : null,
    isOrg && draft.foundedYear ? { icon: 'calendar' as const, text: `Founded ${draft.foundedYear}` } : null,
    !isOrg && draft.establishedYear ? { icon: 'calendar' as const, text: `Est. ${draft.establishedYear}` } : null,
    !isOrg && draft.accreditation.trim() ? { icon: 'check' as const, text: draft.accreditation.trim() } : null,
  ].filter((chip): chip is { icon: 'users' | 'calendar' | 'check'; text: string } => chip !== null);
  const links = [
    draft.website.trim() ? { icon: 'globe' as const, text: draft.website.trim() } : null,
    draft.linkedinUrl.trim() ? { icon: 'link' as const, text: draft.linkedinUrl.trim() } : null,
    draft.contactEmail.trim() ? { icon: 'mail' as const, text: draft.contactEmail.trim() } : null,
  ].filter((link): link is { icon: 'globe' | 'link' | 'mail'; text: string } => link !== null);
  const checklist = (isOrg
    ? ['about', 'city', 'website', 'industry', 'sizeBand']
    : ['about', 'city', 'website', 'state']
  ).map((key) => ({ key, label: FIELD_LABELS[key] ?? key, done: !missing.includes(key) }));

  const ringLength = 2 * Math.PI * 23;
  const stepHelp = [
    `Tell people what your ${isOrg ? 'organisation' : 'institute'} does.`,
    isOrg ? 'Where you are, your field and your size.' : 'Where you are and your accreditation.',
    'How people can reach and find you online.',
  ];

  return page(
    <>
      {/* Top bar: brand, and where you are in the three steps. */}
      <div className="relative flex shrink-0 items-center justify-between gap-4 max-sm:px-4 max-sm:py-3">
        <Link
          href="/org/landing"
          aria-label="I2Hub home"
          className="flex items-center gap-3 rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
        >
          <LogoMark />
          <span className="hidden font-heading text-lg font-bold tracking-tight sm:inline">
            <BrandName />
          </span>
        </Link>

        <ol
          aria-label="Profile steps"
          className="flex items-center gap-1 rounded-full bg-white/80 p-1 shadow-sm ring-1 ring-slate-900/5 backdrop-blur"
        >
          {STEP_TITLES.map((title, index) => {
            const number = index + 1;
            const current = number === step;
            const finished = number < step;
            return (
              <li
                key={title}
                aria-current={current ? 'step' : undefined}
                className={`flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-semibold transition-all duration-200 ${
                  current
                    ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/30'
                    : finished
                      ? 'text-indigo-700'
                      : 'text-slate-500'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-bold ${
                    current
                      ? 'bg-white/20 text-white'
                      : finished
                        ? 'bg-emerald-500 text-white'
                        : 'bg-slate-100 text-slate-500 ring-1 ring-slate-200'
                  }`}
                >
                  {finished ? '✓' : number}
                </span>
                <span className="hidden md:inline">{title}</span>
              </li>
            );
          })}
        </ol>
      </div>

      <div className="relative mt-0 grid min-w-0 flex-1 grid-cols-1 max-sm:grid-rows-1 gap-4 sm:mt-4 sm:gap-6 lg:min-h-0 lg:grid-cols-[300px_minmax(0,1fr)] xl:grid-cols-[340px_minmax(0,1fr)]">
        {/* The organisation page as visitors will see it. */}
        <aside
          aria-label="Page preview"
          className="hidden min-h-0 flex-col overflow-hidden rounded-3xl bg-white shadow-[0_30px_70px_-25px_rgba(16,42,99,0.45)] ring-1 ring-slate-900/5 lg:flex"
        >
          <div className="h-24 shrink-0 bg-gradient-to-r from-slate-800 via-indigo-900 to-indigo-700" aria-hidden="true" />
          <span
            aria-hidden="true"
            className="relative z-10 -mt-8 ml-5 flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border-4 border-white bg-slate-200 text-2xl font-bold uppercase text-slate-600 shadow-sm"
          >
            {view.name.trim().charAt(0)}
          </span>
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-5 pb-5 pt-3">
            <div>
              <p className="font-heading text-lg font-extrabold leading-tight text-slate-900">{view.name}</p>
              <p className="mt-0.5 text-xs text-slate-600">
                {draft.tagline.trim() || (isOrg ? 'Your tagline appears here.' : 'Your institute at a glance.')}
              </p>
              {facts.length > 0 ? <p className="mt-1 text-xs font-medium text-slate-500">{facts.join(' · ')}</p> : null}
            </div>
            {view.verified ? (
              <span className="inline-flex rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
                Domain verified{view.domain ? `: ${view.domain}` : ''}
              </span>
            ) : null}
            <p className="line-clamp-4 text-xs leading-5 text-slate-600">
              {draft.about.trim() || 'What you do appears here.'}
            </p>
            {chips.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {chips.map((chip) => (
                  <span key={chip.text} className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-800">
                    <Icon name={chip.icon} className="h-3 w-3" />
                    {chip.text}
                  </span>
                ))}
              </div>
            ) : null}
            {links.length > 0 ? (
              <ul className="space-y-1.5 border-t border-slate-100 pt-3 text-xs text-slate-600">
                {links.map((link) => (
                  <li key={link.text} className="flex items-center gap-2">
                    <Icon name={link.icon} className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    <span className="truncate">{link.text}</span>
                  </li>
                ))}
              </ul>
            ) : null}

            <div className="rounded-xl bg-slate-50 p-3.5">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
                <span>Profile {percent}% complete</span>
              </div>
              <div
                role="progressbar"
                aria-valuenow={percent}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="Profile completeness"
                className="mt-2 h-2 overflow-hidden rounded-full bg-slate-200"
              >
                <div className="h-full rounded-full bg-indigo-600 transition-all" style={{ width: `${percent}%` }} />
              </div>
              {missing.length > 0 ? (
                <p className="mt-2 text-xs text-slate-600">
                  Missing: {missing.map((key) => FIELD_LABELS[key] ?? key).join(', ')}
                </p>
              ) : (
                <p className="mt-2 text-xs font-medium text-emerald-700">Everything is filled in.</p>
              )}
              <ul className="mt-3 space-y-1.5 text-xs">
                {checklist.map((item) => (
                  <li key={item.key} className={`flex items-center gap-2 ${item.done ? 'text-emerald-700' : 'text-slate-500'}`}>
                    <span aria-hidden="true">{item.done ? '✓' : '○'}</span>
                    {item.label}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </aside>

        <section className="mx-auto flex w-full min-w-0 max-w-3xl flex-col rounded-3xl lg:min-h-0 bg-gradient-to-b from-white via-white to-indigo-50/60 px-4 py-5 shadow-[0_30px_70px_-25px_rgba(16,42,99,0.45)] ring-1 ring-slate-900/5 max-sm:rounded-b-none max-sm:shadow-none max-sm:ring-0 sm:px-8 sm:py-7 lg:max-w-none">
          <div className="mb-3 sm:hidden" aria-hidden="true">
            <p className="mb-1 text-xs font-semibold text-slate-500">Step {step} of 3</p>
            <div className="h-1.5 overflow-hidden rounded-full bg-slate-200">
              <div className="h-full rounded-full bg-indigo-600 transition-all" style={{ width: `${(step / 3) * 100}%` }} />
            </div>
          </div>
          <header className="mb-4 flex shrink-0 items-center gap-3 sm:mb-5 sm:gap-4">
            <svg viewBox="0 0 56 56" className="h-12 w-12 shrink-0 max-sm:hidden sm:h-14 sm:w-14" role="img" aria-label={`Step ${step} of 3`}>
              <circle cx="28" cy="28" r="23" fill="none" stroke="#e0e7ff" strokeWidth="5" />
              <circle
                cx="28"
                cy="28"
                r="23"
                fill="none"
                stroke="#4f46e5"
                strokeWidth="5"
                strokeLinecap="round"
                strokeDasharray={ringLength}
                strokeDashoffset={ringLength * (1 - step / 3)}
                transform="rotate(-90 28 28)"
                style={{ transition: 'stroke-dashoffset 0.5s ease' }}
              />
              <text x="28" y="33" textAnchor="middle" className="fill-indigo-900 text-[15px] font-extrabold">
                {step}/3
              </text>
            </svg>
            <div className="min-w-0">
              <h1 className="font-heading text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">
                {view.name}
              </h1>
              <p className="text-sm text-slate-500">
                {STEP_TITLES[step - 1]}: {stepHelp[step - 1]}{' '}
                <span className="font-medium text-emerald-700">Everything here is optional.</span>
              </p>
            </div>
          </header>

          <div className="min-w-0 pb-2 max-sm:flex-1 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:overflow-x-hidden lg:pr-3">
            {note ? (
              <p role="status" className={`mb-4 rounded-xl border px-3.5 py-2.5 text-sm font-medium ${note.tone}`}>
                {note.text}
                {view.statusReason ? ` Reason: ${view.statusReason}` : ''}
              </p>
            ) : null}

            <div key={step} className={`space-y-4 ${direction === 'fwd' ? 'os-fwd' : 'os-back'}`}>
              {step === 1 && (
                <>
                  {isOrg ? (
                    <Field id="tagline" label="Tagline" counter={`${draft.tagline.length}/300`} hint="One line that says what you do.">
                      <input id="tagline" className={inputClass} maxLength={300} value={draft.tagline} onChange={(e) => set('tagline', e.target.value)} />
                    </Field>
                  ) : null}
                  <Field id="about" label="About" counter={`${draft.about.length}/5000`}>
                    <textarea id="about" rows={5} maxLength={5000} className={`${inputClass} resize-none`} value={draft.about} onChange={(e) => set('about', e.target.value)} placeholder="What you do and who you work with." />
                  </Field>
                  <div>
                    <div className="mb-1.5 flex items-center justify-between gap-3">
                      <p className="text-sm font-semibold text-slate-700">Logo and cover photo</p>
                      <ComingSoon />
                    </div>
                    <div className="grid grid-cols-[88px_minmax(0,1fr)] gap-3" aria-hidden="true">
                      <div className="flex h-20 items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-white/60 text-slate-400">
                        <Icon name="image" className="h-6 w-6" />
                      </div>
                      <div className="flex h-20 items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-white/60 text-xs font-medium text-slate-400">
                        Cover photo
                      </div>
                    </div>
                  </div>
                </>
              )}

              {step === 2 && (
                <>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field id="city" label="City">
                      <IconInput icon="pin" id="city" value={draft.city} onChange={(e) => set('city', e.target.value)} />
                    </Field>
                    {isOrg ? (
                      <Field id="industry" label="Industry">
                        <input id="industry" className={inputClass} value={draft.industry} onChange={(e) => set('industry', e.target.value)} />
                      </Field>
                    ) : (
                      <Field id="state" label="State">
                        <input id="state" className={inputClass} value={draft.state} onChange={(e) => set('state', e.target.value)} />
                      </Field>
                    )}
                    {isOrg ? (
                      <>
                        <div className="sm:col-span-2">
                          <p className="mb-1.5 text-sm font-semibold text-slate-700">Company size</p>
                          <SizeChips value={draft.sizeBand} onChange={(band) => set('sizeBand', band)} />
                          <p className="mt-1 text-xs text-slate-500">Number of people.</p>
                        </div>
                        <Field id="foundedYear" label="Founded in">
                          <IconInput icon="calendar" id="foundedYear" inputMode="numeric" value={draft.foundedYear} onChange={(e) => set('foundedYear', e.target.value.replace(/\D/g, '').slice(0, 4))} placeholder="YYYY" />
                        </Field>
                      </>
                    ) : (
                      <>
                        <Field id="establishedYear" label="Established in">
                          <IconInput icon="calendar" id="establishedYear" inputMode="numeric" value={draft.establishedYear} onChange={(e) => set('establishedYear', e.target.value.replace(/\D/g, '').slice(0, 4))} placeholder="YYYY" />
                        </Field>
                        <Field id="accreditation" label="Accreditation">
                          <input id="accreditation" className={inputClass} value={draft.accreditation} onChange={(e) => set('accreditation', e.target.value)} placeholder="For example NAAC A" />
                        </Field>
                      </>
                    )}
                  </div>
                  {isOrg ? (
                    <Field id="address" label="Address">
                      <textarea id="address" rows={3} maxLength={1000} className={`${inputClass} resize-none`} value={draft.address} onChange={(e) => set('address', e.target.value)} />
                    </Field>
                  ) : null}
                </>
              )}

              {step === 3 && (
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field id="website" label="Website" hint="Include https://">
                    <IconInput icon="globe" id="website" type="url" value={draft.website} onChange={(e) => set('website', e.target.value)} placeholder="https://" />
                  </Field>
                  <Field id="linkedinUrl" label="LinkedIn">
                    <IconInput icon="link" id="linkedinUrl" type="url" value={draft.linkedinUrl} onChange={(e) => set('linkedinUrl', e.target.value)} placeholder="https://linkedin.com/company/…" />
                  </Field>
                  <Field id="contactEmail" label="Contact email">
                    <IconInput icon="mail" id="contactEmail" type="email" value={draft.contactEmail} onChange={(e) => set('contactEmail', e.target.value)} />
                  </Field>
                </div>
              )}
            </div>

            {saveError ? (
              <p role="alert" className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm font-medium text-rose-700">
                {saveError}
              </p>
            ) : null}
            {saved ? (
              <p role="status" className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm font-medium text-emerald-800">
                Saved. You can continue later.
              </p>
            ) : null}
          </div>

          <div className="mt-4 flex shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t border-slate-100 pt-4 sm:pt-5 max-sm:sticky max-sm:bottom-0 max-sm:z-10 max-sm:-mx-4 max-sm:-mb-5 max-sm:bg-white/95 max-sm:px-4 max-sm:pb-4 max-sm:backdrop-blur">
            <Link
              href="/org/landing"
              className="whitespace-nowrap rounded-lg px-3 py-2 text-sm font-semibold text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            >
              Skip for now
            </Link>

            <div className="flex items-center gap-3">
              <button type="button" onClick={saveAndStay} disabled={saving} className={ghostButton}>
                {saving ? 'Saving…' : 'Save'}
              </button>
              {step > 1 && (
                <button type="button" onClick={() => moveTo(step - 1)} disabled={saving} className={ghostButton}>
                  Back
                </button>
              )}
              {step < 3 ? (
                <button type="button" onClick={goNext} disabled={saving} className={primaryButton}>
                  Continue
                  <span aria-hidden="true">&rarr;</span>
                </button>
              ) : (
                <button type="button" onClick={finish} disabled={saving} className={primaryButton}>
                  <Icon name="check" className="h-4 w-4" />
                  Finish
                </button>
              )}
            </div>
          </div>
        </section>
      </div>
    </>,
  );
}
