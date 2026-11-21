'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';

import { useMe } from '@/shared/session/useMe';
import { displayMessage } from '@/shared/api-client/user-message';
import { acceptInvitation, getInvitationByToken, type Invitation } from '@/features/organization/invitations';

const card = 'rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]';
const focus =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600';
const primaryButton = `inline-flex min-h-[44px] items-center justify-center rounded-xl bg-indigo-600 px-5 text-sm font-semibold text-white shadow-md shadow-indigo-600/25 transition-colors hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60 ${focus}`;
const outlineButton = `inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white px-5 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-50 ${focus}`;

type State = 'loading' | 'invalid' | 'ready' | 'accepted' | 'declined';

export default function AcceptInvitePage() {
  const params = useParams<{ token: string }>();
  const token = params.token;
  const [state, setState] = useState<State>('loading');
  const [invite, setInvite] = useState<Invitation | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Accepting needs a signed-in person: the invitation is for a specific account.
  const { me, error: meError } = useMe();
  const signedOut = me === null && meError !== null;

  useEffect(() => {
    getInvitationByToken(token)
      .then((found) => {
        setInvite(found);
        setState(found ? 'ready' : 'invalid');
      })
      .catch(() => setState('invalid'));
  }, [token]);

  async function onAccept() {
    setBusy(true);
    setError(null);
    try {
      await acceptInvitation(token);
      setState('accepted');
    } catch (err) {
      setError(displayMessage(err, 'Could not accept the invitation.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-md items-center px-4 py-10">
      <div className={`${card} w-full p-6 text-center`}>
        {state === 'loading' ? (
          <p className="text-sm text-slate-500">Checking your invitation…</p>
        ) : null}

        {state === 'invalid' ? (
          <>
            <h1 className="font-heading text-xl font-extrabold text-slate-900">Link not valid</h1>
            <p className="mt-2 text-sm text-slate-600">
              This invitation link is invalid, expired or already used. Ask your admin to send a new one.
            </p>
            <Link href="/" className={`${outlineButton} mt-5`}>
              Go to home
            </Link>
          </>
        ) : null}

        {state === 'ready' && invite ? (
          <>
            <h1 className="font-heading text-xl font-extrabold text-slate-900">You are invited</h1>
            <p className="mt-2 text-sm text-slate-600">
              You have been invited to join an organisation as{' '}
              <span className="font-semibold capitalize text-slate-900">{invite.role}</span>.
            </p>
            <p className="mt-1 text-xs text-slate-500">Invited email: {invite.email}</p>
            {error ? (
              <p role="alert" className="mt-3 text-sm font-medium text-rose-700">
                {error}
              </p>
            ) : null}
            {signedOut ? (
              <div className="mt-5">
                <p className="text-sm text-slate-600">Sign in with {invite.email} to accept this invitation.</p>
                <Link href={`/login?next=${encodeURIComponent(`/invite/${token}`)}`} className={`${primaryButton} mt-3`}>
                  Sign in to accept
                </Link>
              </div>
            ) : (
            <div className="mt-5 flex justify-center gap-3">
              <button type="button" onClick={onAccept} disabled={busy || me === null} className={primaryButton}>
                {busy ? 'Accepting…' : 'Accept'}
              </button>
              <button type="button" onClick={() => setState('declined')} className={outlineButton}>
                Decline
              </button>
            </div>
            )}
            <p className="mt-4 text-xs text-amber-800">
              Preview only: this does not add you to a real team yet.
            </p>
          </>
        ) : null}

        {state === 'accepted' ? (
          <>
            <h1 className="font-heading text-xl font-extrabold text-slate-900">Invitation accepted</h1>
            <p className="mt-2 text-sm text-slate-600">Preview only: no real membership was created.</p>
            <Link href="/" className={`${primaryButton} mt-5`}>
              Continue
            </Link>
          </>
        ) : null}

        {state === 'declined' ? (
          <>
            <h1 className="font-heading text-xl font-extrabold text-slate-900">Invitation declined</h1>
            <Link href="/" className={`${outlineButton} mt-5`}>
              Go to home
            </Link>
          </>
        ) : null}
      </div>
    </main>
  );
}