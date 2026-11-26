'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState, type FormEvent } from 'react';

import {
  addEmail,
  fetchEmails,
  makePrimaryEmail,
  removeEmail,
  resendEmailCode,
  verifyEmail,
  type AccountEmail,
  type AccountEmails,
} from '@/features/identity/api/emails';
import { getErrorMessage } from '@/shared/api-client/client';
import { SettingsRowsSkeleton } from '@/shared/layout/PageSkeletons';
import VerifiedTick from '@/shared/ui/VerifiedTick';
import { rowButton } from '@/features/identity/components/settings/SettingsCard';

const ROW = 'rounded-2xl bg-primary-soft px-4 py-3.5';
const INPUT =
  'min-h-[40px] w-full rounded-xl border border-line-strong bg-white px-3 text-sm text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary';
const PRIMARY_BUTTON =
  'inline-flex min-h-[40px] shrink-0 cursor-pointer items-center justify-center rounded-xl bg-primary px-4 text-sm font-bold text-white transition-colors hover:bg-primary/90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-60';
const PILL = 'inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold';

type Pending = { kind: 'code' | 'password'; id: string } | null;

/**
 * Settings -> Emails: the sign-in email plus addresses the person adds. A code
 * proves each one; a proved institution or work address earns the verified
 * tick beside their name. The tick is a display mark only, and the server
 * alone decides it.
 */
export default function EmailsCard() {
  const [state, setState] = useState<AccountEmails | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [newEmail, setNewEmail] = useState('');
  const [pending, setPending] = useState<Pending>(null);
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');

  const load = useCallback(() => {
    setLoadError(null);
    fetchEmails()
      .then(setState)
      .catch((err: unknown) => setLoadError(getErrorMessage(err)));
  }, []);

  useEffect(() => load(), [load]);

  /** Runs one change; the answer is the new list, or an error to show. */
  async function run(action: () => Promise<AccountEmails | void>, done?: string) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const next = await action();
      if (next) setState(next);
      if (done) setNotice(done);
      return true;
    } catch (err) {
      setError(getErrorMessage(err));
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function onAdd(event: FormEvent) {
    event.preventDefault();
    const email = newEmail.trim();
    if (!email) return;
    let added: AccountEmail | undefined;
    const ok = await run(async () => {
      const next = await addEmail(email);
      added = next.emails.find((e) => e.email === email.toLowerCase());
      return next;
    }, `We sent a 6-digit code to ${email.toLowerCase()}.`);
    if (ok) {
      setNewEmail('');
      if (added) {
        setPending({ kind: 'code', id: added.id });
        setCode('');
      }
    }
  }

  async function onVerify(event: FormEvent, row: AccountEmail) {
    event.preventDefault();
    const ok = await run(() => verifyEmail(row.id, code.trim()), `${row.email} is verified.`);
    if (ok) setPending(null);
  }

  async function onMakePrimary(event: FormEvent, row: AccountEmail) {
    event.preventDefault();
    const ok = await run(() => makePrimaryEmail(row.id, password), `${row.email} is now your sign-in email.`);
    if (ok) {
      setPending(null);
      setPassword('');
    }
  }

  if (loadError) {
    return (
      <p role="alert" className="rounded-2xl bg-danger/10 px-4 py-3 text-sm font-medium text-danger">
        {loadError}{' '}
        <button type="button" onClick={load} className="font-bold underline">
          Try again
        </button>
      </p>
    );
  }
  if (!state) return <SettingsRowsSkeleton label="Loading your emails…" />;

  return (
    <div className="space-y-4">
      {state.verified ? (
        <p className="flex flex-wrap items-center gap-1.5 text-sm text-ink">
          <VerifiedTick size="md" />
          <span>
            You have the verified badge, from your <strong>{state.verifiedDomain}</strong> email.
          </span>
        </p>
      ) : (
        <p className="text-sm text-ink">
          Add and verify your institution or work email to get the verified ✓ badge.
        </p>
      )}
      <p className="text-xs text-muted">
        The badge only shows beside your name. Other people never see your email addresses; we use them to sign you
        in and to send codes. <Link href="/privacy" className="font-semibold text-primary underline">Privacy notice</Link>
      </p>

      <ul className="space-y-2.5" aria-label="Your email addresses">
        {state.emails.map((row) => (
          <li key={row.id} className={ROW}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="break-all text-sm font-semibold text-ink">{row.email}</p>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {row.isPrimary ? <span className={`${PILL} bg-[#dfe3ff] text-primary`}>Sign-in email</span> : null}
                  {row.isVerified ? (
                    <span className={`${PILL} bg-[#ECFDF5] text-[#128807]`}>Verified</span>
                  ) : (
                    <span className={`${PILL} bg-[#fff4e5] text-[#92400E]`}>Not verified</span>
                  )}
                  {row.workDomain ? (
                    <span className={`${PILL} bg-white text-ink`}>Work or institution email</span>
                  ) : null}
                </div>
              </div>

              {!row.isPrimary ? (
                <div className="flex flex-wrap items-center gap-2">
                  {row.isVerified ? (
                    <button
                      type="button"
                      className={rowButton}
                      disabled={busy}
                      onClick={() => {
                        setPending({ kind: 'password', id: row.id });
                        setPassword('');
                      }}
                    >
                      Make sign-in email
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        className={rowButton}
                        disabled={busy}
                        onClick={() => {
                          setPending({ kind: 'code', id: row.id });
                          setCode('');
                        }}
                      >
                        Enter code
                      </button>
                      <button
                        type="button"
                        className={rowButton}
                        disabled={busy}
                        onClick={() => void run(() => resendEmailCode(row.id), `We sent a new code to ${row.email}.`)}
                      >
                        Resend code
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    className={rowButton}
                    disabled={busy}
                    aria-label={`Remove ${row.email}`}
                    onClick={() => void run(() => removeEmail(row.id), `${row.email} was removed.`)}
                  >
                    Remove
                  </button>
                </div>
              ) : null}
            </div>

            {pending?.id === row.id && pending.kind === 'code' ? (
              <form onSubmit={(e) => void onVerify(e, row)} className="mt-3 flex flex-wrap items-end gap-2">
                <label className="min-w-[10rem] flex-1 text-xs font-semibold text-ink">
                  Code sent to {row.email}
                  <input
                    className={`${INPUT} mt-1 tracking-[0.3em]`}
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    value={code}
                    onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                  />
                </label>
                <button type="submit" className={PRIMARY_BUTTON} disabled={busy || code.length !== 6}>
                  Verify
                </button>
              </form>
            ) : null}

            {pending?.id === row.id && pending.kind === 'password' ? (
              <form onSubmit={(e) => void onMakePrimary(e, row)} className="mt-3 flex flex-wrap items-end gap-2">
                <label className="min-w-[10rem] flex-1 text-xs font-semibold text-ink">
                  Your password, to change your sign-in email
                  <input
                    className={`${INPUT} mt-1`}
                    type="password"
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </label>
                <button type="submit" className={PRIMARY_BUTTON} disabled={busy || !password}>
                  Confirm
                </button>
              </form>
            ) : null}
          </li>
        ))}
      </ul>

      <form onSubmit={(e) => void onAdd(e)} className="flex flex-wrap items-end gap-2">
        <label className="min-w-[14rem] flex-1 text-xs font-semibold text-ink">
          Add an email
          <input
            className={`${INPUT} mt-1`}
            type="email"
            autoComplete="email"
            placeholder="name@institute.ac.in"
            value={newEmail}
            onChange={(e) => setNewEmail(e.target.value)}
          />
        </label>
        <button type="submit" className={PRIMARY_BUTTON} disabled={busy || !newEmail.trim()}>
          Add email
        </button>
      </form>

      {error ? (
        <p role="alert" className="rounded-2xl bg-danger/10 px-4 py-3 text-sm font-medium text-danger">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p role="status" className="text-sm font-semibold text-[#128807]">
          {notice}
        </p>
      ) : null}
    </div>
  );
}
