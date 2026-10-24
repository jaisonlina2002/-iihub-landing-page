'use client';

import Link from 'next/link';
import AppShell from '@/components/app/AppShell';
import Select from '@/components/ui/Select';
import { useEffect, useState, type FormEvent } from 'react';
import {
  OrgProfileError,
  SIZE_BANDS,
  getOrgProfile,
  saveOrgProfile,
  type OrgProfileFields,
  type OrgProfileView,
} from '@/lib/api/orgProfile';

/**
 * Profile setup for an organisation or institute admin. One page, one form:
 * the fields shown depend on whether the account is a company or an institute.
 * Everything is optional to save; the completeness bar shows what is still
 * missing for a finished profile.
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

const SIZE_OPTIONS = [
  { value: '', label: 'Select size' },
  ...SIZE_BANDS.map((band) => ({ value: band, label: `${band} people` })),
];

const inputClass =
  'w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 shadow-sm placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/30';
const labelClass = 'mb-1 block text-sm font-medium text-slate-700';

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

function Field({
  id,
  label,
  hint,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label htmlFor={id} className={labelClass}>
        {label}
      </label>
      {children}
      {hint ? <p className="mt-1 text-xs text-slate-500">{hint}</p> : null}
    </div>
  );
}

export default function OrgProfileSetupPage() {
  const [view, setView] = useState<OrgProfileView | null>(null);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [loadError, setLoadError] = useState<OrgProfileError | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getOrgProfile()
      .then((data) => {
        if (cancelled) return;
        setView(data);
        setDraft(toDraft(data.profile));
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

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!view || saving) return;
    setSaving(true);
    setSaveError(null);
    try {
      const next = await saveOrgProfile(toPayload(view.kind, draft));
      setView(next);
      setDraft(toDraft(next.profile));
      setSaved(true);
    } catch (error) {
      setSaveError(
        error instanceof OrgProfileError
          ? error.message
          : 'Something went wrong. Please try again.',
      );
    } finally {
      setSaving(false);
    }
  }

  const shell = (children: React.ReactNode) => (
    <AppShell variant="org">
      <div className="mx-auto max-w-2xl px-4 py-6">{children}</div>
    </AppShell>
  );

  if (loadError) {
    return shell(
      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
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
    return shell(<p className="text-center text-sm text-slate-500">Loading…</p>);
  }

  const isOrg = view.kind === 'organization';
  const note = STATUS_NOTE[view.status];
  const { percent, missing } = view.completeness;

  return shell(
    <form
      onSubmit={onSubmit}
      className="space-y-6 overflow-hidden rounded-lg border border-slate-200 bg-white pb-6 sm:pb-8 [&>*:not(.org-cover)]:mx-6 sm:[&>*:not(.org-cover)]:mx-8"
    >
      <div className="org-cover h-24 bg-slate-800" aria-hidden="true" />
      <header className="-mt-14 space-y-2">
        <span
          aria-hidden="true"
          className="flex h-20 w-20 items-center justify-center rounded-lg border-4 border-white bg-slate-200 text-3xl font-bold uppercase text-slate-600"
        >
          {view.name.trim().charAt(0)}
        </span>
        <h1 className="font-heading text-2xl font-extrabold tracking-tight text-slate-900">
          {view.name}
        </h1>
        <p className="text-sm text-slate-600">
          Tell people about your {isOrg ? 'organisation' : 'institute'}. You can
          come back and change this at any time.
        </p>
        {view.verified ? (
          <span className="inline-flex rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
            Domain verified{view.domain ? `: ${view.domain}` : ''}
          </span>
        ) : null}
      </header>

      {note ? (
        <p role="status" className={`rounded-xl border px-3.5 py-2.5 text-sm font-medium ${note.tone}`}>
          {note.text}
          {view.statusReason ? ` Reason: ${view.statusReason}` : ''}
        </p>
      ) : null}

      <div>
        <div className="mb-1 flex items-center justify-between text-xs font-medium text-slate-600">
          <span>Profile {percent}% complete</span>
          {missing.length > 0 ? (
            <span>
              Missing: {missing.map((key) => FIELD_LABELS[key] ?? key).join(', ')}
            </span>
          ) : null}
        </div>
        <div
          role="progressbar"
          aria-valuenow={percent}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Profile completeness"
          className="h-2 overflow-hidden rounded-full bg-slate-100"
        >
          <div className="h-full rounded-full bg-indigo-600 transition-all" style={{ width: `${percent}%` }} />
        </div>
      </div>

      {isOrg ? (
        <Field id="tagline" label="Tagline" hint="One line, up to 300 characters.">
          <input id="tagline" className={inputClass} maxLength={300} value={draft.tagline} onChange={(e) => set('tagline', e.target.value)} />
        </Field>
      ) : null}

      <Field id="about" label="About">
        <textarea id="about" rows={4} maxLength={5000} className={`${inputClass} resize-none`} value={draft.about} onChange={(e) => set('about', e.target.value)} placeholder="What you do and who you work with." />
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="city" label="City">
          <input id="city" className={inputClass} value={draft.city} onChange={(e) => set('city', e.target.value)} />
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
            <Field id="sizeBand" label="Company size">
              <Select
                id="sizeBand"
                value={draft.sizeBand}
                onChange={(band) => set('sizeBand', band)}
                placeholder="Select size"
                options={SIZE_OPTIONS}
              />
            </Field>
            <Field id="foundedYear" label="Founded in">
              <input id="foundedYear" inputMode="numeric" className={inputClass} value={draft.foundedYear} onChange={(e) => set('foundedYear', e.target.value.replace(/\D/g, '').slice(0, 4))} placeholder="YYYY" />
            </Field>
          </>
        ) : (
          <>
            <Field id="establishedYear" label="Established in">
              <input id="establishedYear" inputMode="numeric" className={inputClass} value={draft.establishedYear} onChange={(e) => set('establishedYear', e.target.value.replace(/\D/g, '').slice(0, 4))} placeholder="YYYY" />
            </Field>
            <Field id="accreditation" label="Accreditation">
              <input id="accreditation" className={inputClass} value={draft.accreditation} onChange={(e) => set('accreditation', e.target.value)} placeholder="For example NAAC A" />
            </Field>
          </>
        )}
      </div>

      {isOrg ? (
        <Field id="address" label="Address">
          <textarea id="address" rows={2} maxLength={1000} className={`${inputClass} resize-none`} value={draft.address} onChange={(e) => set('address', e.target.value)} />
        </Field>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="website" label="Website" hint="Include https://">
          <input id="website" type="url" className={inputClass} value={draft.website} onChange={(e) => set('website', e.target.value)} placeholder="https://" />
        </Field>
        <Field id="linkedinUrl" label="LinkedIn">
          <input id="linkedinUrl" type="url" className={inputClass} value={draft.linkedinUrl} onChange={(e) => set('linkedinUrl', e.target.value)} placeholder="https://linkedin.com/company/…" />
        </Field>
        <Field id="contactEmail" label="Contact email">
          <input id="contactEmail" type="email" className={inputClass} value={draft.contactEmail} onChange={(e) => set('contactEmail', e.target.value)} />
        </Field>
      </div>

      {saveError ? (
        <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm font-medium text-rose-700">
          {saveError}
        </p>
      ) : null}
      {saved ? (
        <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm font-medium text-emerald-800">
          Saved.
        </p>
      ) : null}

      <div className="flex items-center justify-between gap-3">
        <Link href="/org/landing" className="text-sm font-semibold text-slate-500 hover:text-slate-800">
          Skip for now
        </Link>
        <button
          type="submit"
          disabled={saving}
          className="rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 disabled:opacity-60"
        >
          {saving ? 'Saving…' : 'Save profile'}
        </button>
      </div>
    </form>,
  );
}
