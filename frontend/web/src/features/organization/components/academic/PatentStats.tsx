'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { listAcademic, NO_PATENTS, updatePatents, type PatentStats } from '@/features/organization/api/academic';
import { displayMessage } from '@shared/api/user-message';

const focus =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600';
const card = 'rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]';

export const PATENT_FIELDS = [
  { key: 'filed', label: 'Patents filed', tone: 'bg-indigo-50 text-indigo-700', icon: 'M7 3h7l5 5v13H7zM14 3v5h5' },
  { key: 'published', label: 'Patents published', tone: 'bg-amber-50 text-amber-700', icon: 'M4 5h16v14H4zM8 9h8M8 13h8M8 17h5' },
  { key: 'granted', label: 'Patents granted', tone: 'bg-emerald-50 text-emerald-700', icon: 'M12 3l2.5 5 5.5.8-4 3.9.9 5.5L12 15.6 7.1 18.2 8 12.7 4 8.8 9.5 8z' },
] as const;

export const REPORTED_NOTE = 'Reported by the institution; not verified by I2HUB.';

const formatNumber = (n: number) => new Intl.NumberFormat('en-IN').format(n);

/** Three metric cards (dashboard). */
export function PatentStatCards({ patents }: { patents: PatentStats }) {
  return (
    <ul className="grid gap-3 sm:grid-cols-3" aria-label="Patent statistics">
      {PATENT_FIELDS.map((field) => (
        <li key={field.key} className="flex items-center gap-3 rounded-xl border border-slate-200/80 bg-white p-4">
          <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${field.tone}`} aria-hidden="true">
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round">
              <path d={field.icon} />
            </svg>
          </span>
          <span className="min-w-0">
            <span className="block text-xs font-semibold uppercase tracking-wide text-slate-500">{field.label}</span>
            <span className="font-heading block text-2xl font-extrabold tabular-nums text-slate-900">{formatNumber(patents[field.key])}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

/** "642" -> 642; anything that is not a whole number from 0 up is null. */
export function parseCount(raw: string): number | null {
  const text = raw.trim();
  if (!/^\d{1,7}$/.test(text)) return null;
  const n = Number(text);
  return n <= 1_000_000 ? n : null;
}

/** The institution profile's editor for the three patent figures. */
export default function PatentStatsForm() {
  const [saved, setSaved] = useState<PatentStats | null>(null);
  const [values, setValues] = useState<Record<'filed' | 'published' | 'granted', string>>({ filed: '', published: '', granted: '' });
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    listAcademic()
      .then((lists) => {
        if (cancelled) return;
        const patents = lists.patents ?? NO_PATENTS;
        setSaved(patents);
        setValues({ filed: String(patents.filed), published: String(patents.published), granted: String(patents.granted) });
      })
      .catch((err: unknown) => {
        if (!cancelled) setLoadError(displayMessage(err, 'Could not load the patent statistics.'));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const filed = parseCount(values.filed);
    const published = parseCount(values.published);
    const granted = parseCount(values.granted);
    if (filed === null || published === null || granted === null) {
      setDone(false);
      return setError('Enter whole numbers, 0 or more (no minus signs or decimals).');
    }
    setBusy(true);
    setError(null);
    setDone(false);
    try {
      setSaved(await updatePatents({ filed, published, granted }));
      setDone(true);
    } catch (err) {
      setError(displayMessage(err, 'Could not save. Please try again.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className={`${card} p-5 sm:p-6`} aria-labelledby="patents-heading" noValidate>
      <h2 id="patents-heading" className="font-heading text-lg font-bold text-slate-900">Patent statistics</h2>
      <p className="mt-1 text-sm text-slate-600">Shown on your dashboard. {REPORTED_NOTE}</p>
      {loadError ? (
        <p role="alert" className="mt-3 text-sm font-medium text-rose-700">{loadError}</p>
      ) : !saved ? (
        <p role="status" className="mt-3 text-sm text-slate-500">Loading…</p>
      ) : (
        <>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            {PATENT_FIELDS.map((field) => (
              <div key={field.key}>
                <label htmlFor={`patents-${field.key}`} className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                  {field.label}
                </label>
                <input
                  id={`patents-${field.key}`}
                  inputMode="numeric"
                  pattern="[0-9]*"
                  value={values[field.key]}
                  onChange={(e) => setValues((v) => ({ ...v, [field.key]: e.target.value }))}
                  aria-invalid={parseCount(values[field.key]) === null}
                  className={`min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 text-sm tabular-nums text-slate-900 aria-[invalid=true]:border-rose-400 ${focus}`}
                />
              </div>
            ))}
          </div>
          <div className="mt-3 flex items-center justify-between gap-3">
            {error ? (
              <p role="alert" className="text-sm font-medium text-rose-700">{error}</p>
            ) : done ? (
              <p role="status" className="text-sm font-medium text-emerald-700">Saved.</p>
            ) : (
              <span />
            )}
            <button
              type="submit"
              disabled={busy}
              className={`min-h-[44px] shrink-0 rounded-xl bg-indigo-600 px-5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60 ${focus}`}
            >
              {busy ? 'Saving…' : 'Save'}
            </button>
          </div>
        </>
      )}
    </form>
  );
}
