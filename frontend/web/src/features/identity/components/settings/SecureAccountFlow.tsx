'use client';

import { CheckCircle2, KeyRound, Lock, LogOut, ShieldCheck, Smartphone, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';

import { getErrorMessage } from '@/shared/api-client/client';
import { signOutOtherSessions, signOutSession, type SessionView } from '@/features/identity/api/loginActivity';

/**
 * "Secure my account" (M2-6-20A).
 *
 * The way in is "This wasn't me" on a sign-in the person does not recognise.
 * From there one guided path: see which device it was, end that session, end
 * the others if they want, change the password, and turn on two-step
 * verification when that arrives.
 *
 * Every step works on its own as well as in order: the person may only want
 * the one device ended. Nothing here shows a session id, a token or a full
 * network address - the server sends the shortened ones and only to their
 * owner.
 */

/** One step of the flow. */
type Step = 'review' | 'signed-out' | 'others' | 'password' | 'two-step';

const STEPS: { id: Step; title: string; text: string }[] = [
  { id: 'review', title: 'Review your devices', text: 'Look for the device you do not recognise.' },
  { id: 'signed-out', title: 'Sign that device out', text: 'It loses access at once.' },
  { id: 'others', title: 'Sign out the other devices', text: 'Only if you do not trust them either.' },
  { id: 'password', title: 'Change your password', text: 'That also signs the others out and forgets remembered devices.' },
  { id: 'two-step', title: 'Turn on two-step verification', text: 'A code as well as your password, the next time you sign in.' },
];

export function SecureAccountFlow({
  /** The sign-in the person did not recognise, when they came from one. */
  suspect,
  onClose,
  onChanged,
}: {
  /** The device label of the sign-in that worried them. */
  suspect?: string | null;
  onClose: () => void;
  /** Called after a session was ended, so the page can read the new state. */
  onChanged?: () => void;
}) {
  const [sessions, setSessions] = useState<SessionView[]>([]);
  const [done, setDone] = useState<Step[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const { fetchSessions } = await import('@/features/identity/api/loginActivity');
      setSessions(await fetchSessions());
    } catch (cause) {
      setError(getErrorMessage(cause));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [busy, onClose]);

  const isDone = (step: Step) => done.includes(step);

  const endOne = async (session: SessionView) => {
    setBusy(true);
    setError(null);
    try {
      await signOutSession(session.id);
      setDone((steps) => (steps.includes('signed-out') ? steps : [...steps, 'signed-out']));
      await load();
      onChanged?.();
    } catch (cause) {
      setError(getErrorMessage(cause));
    } finally {
      setBusy(false);
    }
  };

  const endOthers = async () => {
    setBusy(true);
    setError(null);
    try {
      await signOutOtherSessions();
      setDone((steps) => (steps.includes('others') ? steps : [...steps, 'others']));
      await load();
      onChanged?.();
    } catch (cause) {
      setError(getErrorMessage(cause));
    } finally {
      setBusy(false);
    }
  };

  const stepState = (step: Step) => (isDone(step) ? 'done' : 'todo');
  return (
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm"
      onClick={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="secure-account-title"
        className="w-full max-w-lg overflow-hidden rounded-2xl border border-[#c3ceec] bg-white shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
          <div className="min-w-0">
            <h2 id="secure-account-title" className="font-heading text-base font-bold text-ink">
              Secure my account
            </h2>
            <p className="mt-1 text-[13px] text-muted">
              {suspect ? <>We do not recognise <span className="font-semibold text-ink">{suspect}</span>. Here is what you can do.</> : 'Here is what you can do, step by step.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#565e74] transition-colors hover:bg-[#F1F5F9] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <ol className="max-h-[60vh] space-y-3 overflow-y-auto px-5 py-4">
          {STEPS.map((step) => (
            <li
              key={step.id}
              aria-current={stepState(step.id) === 'todo' && step.id === 'review' ? 'step' : undefined}
              className={`rounded-2xl border px-4 py-3.5 ${
                stepState(step.id) === 'done' ? 'border-[#bfe6c6] bg-[#f2fbf3]' : 'border-line bg-[#F8FAFC]'
              }`}
            >
              <div className="flex items-start gap-3">
                <span
                  aria-hidden="true"
                  className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                    stepState(step.id) === 'done' ? 'bg-[#d9f0dc] text-[#128807]' : 'bg-white text-primary ring-1 ring-[#e3e9fb]'
                  }`}
                >
                  {stepState(step.id) === 'done' ? <CheckCircle2 className="h-4 w-4" strokeWidth={2.2} /> : <StepIcon step={step.id} />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[15px] font-semibold text-ink">{step.title}</p>
                  <p className="mt-0.5 text-[13px] leading-snug text-muted">{step.text}</p>

                  {step.id === 'review' ? (
                    <ul aria-label="Your devices" className="mt-3 space-y-2">
                      {sessions.length === 0 ? (
                        <li className="text-[13px] text-muted">Reading your devices…</li>
                      ) : (
                        sessions.map((session) => {
                          const suspectDevice = suspect && session.device === suspect;
                          return (
                            <li
                              key={session.id}
                              className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 ${
                                suspectDevice ? 'border-danger/40 bg-danger-soft' : 'border-line bg-white'
                              }`}
                            >
                              <span className="flex min-w-0 items-center gap-2 text-[13px] font-medium text-ink">
                                <Smartphone className="h-4 w-4 shrink-0 text-muted" strokeWidth={1.9} aria-hidden="true" />
                                <span className="truncate">{session.device}</span>
                                {session.current ? <span className="text-[11px] font-bold uppercase text-muted">This device</span> : null}
                                {suspectDevice ? <span className="text-[11px] font-bold uppercase text-danger">Not you?</span> : null}
                              </span>
                              <button
                                type="button"
                                disabled={busy || session.current || isDone('signed-out')}
                                onClick={() => void endOne(session)}
                                aria-label={`Sign out ${session.device}`}
                                className="inline-flex min-h-[32px] cursor-pointer items-center gap-1.5 rounded-lg border border-[#c3ceec] bg-white px-3 text-[13px] font-semibold text-[#0b1c30] transition-colors hover:bg-[#F8FAFC] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                <LogOut className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                                Sign out
                              </button>
                            </li>
                          );
                        })
                      )}
                    </ul>
                  ) : null}

                  {step.id === 'signed-out' ? (
                    <p className="mt-2 text-[13px] font-medium text-[#128807]">
                      {isDone('signed-out') ? 'That device has been signed out.' : 'Pick the device above and sign it out.'}
                    </p>
                  ) : null}

                  {step.id === 'others' ? (
                    <button
                      type="button"
                      disabled={busy || isDone('others')}
                      onClick={() => void endOthers()}
                      className="mt-2 inline-flex min-h-[32px] cursor-pointer items-center gap-1.5 rounded-lg border border-[#c3ceec] bg-white px-3 text-[13px] font-semibold text-[#0b1c30] transition-colors hover:bg-[#F8FAFC] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <LogOut className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                      {isDone('others') ? 'Other devices signed out' : 'Sign out all other devices'}
                    </button>
                  ) : null}

                  {step.id === 'password' ? (
                    <a
                      href="/settings#password-security"
                      className="mt-2 inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-[#c3ceec] bg-white px-3 text-[13px] font-semibold text-[#0b1c30] transition-colors hover:bg-[#F8FAFC] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                    >
                      <KeyRound className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                      Change my password
                    </a>
                  ) : null}

                  {step.id === 'two-step' ? (
                    <p className="mt-2 text-[13px] text-muted">
                      Two-step verification is not switched on yet. We will write to you the day it is.
                    </p>
                  ) : null}
                </div>
              </div>
            </li>
          ))}
        </ol>

        {error ? (
          <p role="alert" className="mx-5 mb-4 rounded-xl border border-danger/30 bg-danger-soft px-3 py-2 text-[13px] font-medium text-danger">
            {error}
          </p>
        ) : null}

        <div className="flex items-center justify-between gap-3 border-t border-line bg-[#F8FAFC] px-5 py-3">
          <p className="flex items-center gap-1.5 text-[12px] text-muted">
            <ShieldCheck className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
            Every step here is recorded on your account.
          </p>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="min-h-[38px] cursor-pointer rounded-xl bg-[#FF9933] px-4 text-sm font-bold text-[#0F172A] transition-colors hover:bg-[#F59E0B] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-60"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}

/** The little icon of each step. */
function StepIcon({ step }: { step: Step }) {
  if (step === 'review') return <Smartphone className="h-4 w-4" strokeWidth={2} aria-hidden="true" />;
  if (step === 'password') return <KeyRound className="h-4 w-4" strokeWidth={2} aria-hidden="true" />;
  if (step === 'two-step') return <Lock className="h-4 w-4" strokeWidth={2} aria-hidden="true" />;
  return <LogOut className="h-4 w-4" strokeWidth={2} aria-hidden="true" />;
}
