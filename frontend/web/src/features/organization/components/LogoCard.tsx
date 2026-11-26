'use client';

import { useEffect, useRef, useState } from 'react';

import {
  LOGO_MAX_BYTES,
  deleteLogo,
  getLogoStatus,
  uploadLogo,
  type LogoView,
} from '@/features/organization/api/logo';
import { displayMessage } from '@shared/api/user-message';
import { UploadScanStatus } from '@/shared/ui/UploadScanStatus';

/**
 * The organisation or institution logo. Upload, status, remove. The bytes go
 * in the background before anything is shown; until then the public page shows the initials. Institutions and organisations both get this card on Settings →
 * Account.
 */

const card = 'rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]';
const focus =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600';
const button = `inline-flex min-h-[44px] items-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50 ${focus}`;
const primary = `inline-flex min-h-[44px] items-center rounded-xl bg-indigo-600 px-4 text-sm font-semibold text-white hover:bg-indigo-700 ${focus}`;

export default function LogoCard() {
  const [view, setView] = useState<LogoView | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  async function load() {
    try {
      setLoadError(null);
      setView(await getLogoStatus());
    } catch (err) {
      setLoadError(displayMessage(err, 'Something went wrong. Please try again.'));
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function pick(file: File | undefined) {
    if (!file) return;
    if (file.type !== 'image/png' && file.type !== 'image/jpeg') {
      setError('Choose a PNG or JPG image.');
      return;
    }
    if (file.size > LOGO_MAX_BYTES) {
      setError('A logo can be up to 2 MB.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      setView(await uploadLogo(file));
      setConfirming(false);
    } catch (err) {
      setError(displayMessage(err, 'Something went wrong. Please try again.'));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      await deleteLogo();
      setView({ status: 'not_set' });
      setConfirming(false);
    } catch (err) {
      setError(displayMessage(err, 'Something went wrong. Please try again.'));
    } finally {
      setBusy(false);
    }
  }

  if (loadError) {
    return (
      <section className={`${card} space-y-3 p-5 sm:p-6`} aria-labelledby="logo-card">
        <h2 id="logo-card" className="font-heading text-lg font-bold text-slate-900">Page logo</h2>
        <p role="alert" className="text-sm font-medium text-rose-700">{loadError}</p>
        <button type="button" onClick={() => void load()} className={button}>
          Try again
        </button>
      </section>
    );
  }

  if (!view) {
    return (
      <section className={`${card} p-5 sm:p-6`} aria-labelledby="logo-card">
        <h2 id="logo-card" className="font-heading text-lg font-bold text-slate-900">Page logo</h2>
        <p className="mt-2 text-sm text-slate-500">Loading…</p>
      </section>
    );
  }

  return (
    <section className={`${card} p-5 sm:p-6`} aria-labelledby="logo-card">
      <h2 id="logo-card" className="font-heading text-lg font-bold text-slate-900">Page logo</h2>
      <p className="mt-1 text-sm text-slate-600">
        PNG or JPG, up to 2 MB. It shows on your page after upload.
      </p>

            {view.status === 'pending' || view.status === 'stalled' ? (
        <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <UploadScanStatus status={view.status === 'stalled' ? 'stalled' : 'pending'} note="Your page shows the initials until then." className="text-sm text-amber-900" />
        </div>
      ) : null}
      {view.status === 'clean' ? (
        <p className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          Live — your logo is on the page.
        </p>
      ) : null}
      {view.status === 'infected' ? (
        <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900">
          <UploadScanStatus status="infected" className="text-sm text-rose-900" />
        </div>
      ) : null}
      {view.status === 'failed' ? (
        <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900">
          <UploadScanStatus status="failed" className="text-sm text-rose-900" />
        </div>
      ) : null}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <input
          ref={fileRef}
          type="file"
          accept="image/png,image/jpeg"
          className="sr-only"
          aria-hidden="true"
          tabIndex={-1}
          onChange={(e) => {
            void pick(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          disabled={busy}
          className={`${view.status === 'not_set' ? primary : button} disabled:cursor-not-allowed disabled:opacity-60`}
        >
          {view.status === 'not_set' ? 'Upload logo' : 'Replace logo'}
        </button>
        {view.status !== 'not_set' ? (
          confirming ? (
            <>
              <span className="text-sm text-slate-600">The logo is deleted from storage.</span>
              <button type="button" onClick={() => void remove()} disabled={busy} className={`${button} border-rose-300 bg-rose-50 text-rose-700 hover:bg-rose-100`}>
                Confirm remove
              </button>
              <button type="button" onClick={() => setConfirming(false)} disabled={busy} className={button}>
                Cancel
              </button>
            </>
          ) : (
            <button type="button" onClick={() => setConfirming(true)} disabled={busy} className={button}>
              Remove logo
            </button>
          )
        ) : null}
      </div>
      {error ? (
        <p role="alert" className="mt-2 text-sm font-medium text-rose-700">{error}</p>
      ) : null}
    </section>
  );
}
