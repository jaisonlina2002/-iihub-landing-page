'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';

import {
  RELATIONSHIP_LABELS,
  RELATIONSHIP_TYPES,
  acceptInvite,
  associationError,
  declineInvite,
  fetchStatusWith,
  relationshipLabel,
  requestToJoin,
  withdrawAssociation,
  type Association,
  type RelationshipType,
} from '@/features/organization/api/associations';

const focus =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600';
const primary = `inline-flex min-h-[40px] items-center rounded-lg bg-indigo-600 px-4 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60 ${focus}`;
const secondary = `inline-flex min-h-[40px] items-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60 ${focus}`;
const bar = 'flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-3 text-sm text-slate-700';

/**
 * On an institution's page, a person's link with it: ask to join (choosing how
 * they are related), see a request waiting, answer an invite, or leave.
 * Personal accounts only: for anyone else the status call is refused and
 * nothing is drawn. The institution sees only the person's name, photo and the
 * type they choose (said here, at the point of choice).
 */
export default function JoinInstitutionBar({ slug, name }: { slug: string; name: string }) {
  const [state, setState] = useState<{ association: Association | null; eligible: boolean } | null>(null);
  const [hidden, setHidden] = useState(false);
  const [type, setType] = useState<RelationshipType>('current_student');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchStatusWith(slug)
      .then((data) => {
        if (!cancelled) setState({ association: data.association, eligible: data.eligible });
      })
      .catch(() => {
        // Not a personal account, signed out, or unreachable: no bar.
        if (!cancelled) setHidden(true);
      });
    return () => {
      cancelled = true;
    };
  }, [slug]);

  const run = useCallback(async (action: () => Promise<Association>, done: (a: Association) => string) => {
    setBusy(true);
    setMessage(null);
    try {
      const association = await action();
      const open = association.status === 'pending' || association.status === 'active';
      setState((s) => (s ? { ...s, association: open ? association : null } : s));
      setMessage(done(association));
    } catch (e) {
      setMessage(associationError(e, 'That could not be done. Please try again.'));
    } finally {
      setBusy(false);
    }
  }, []);

  if (hidden || !state) return null;
  const a = state.association;

  let body: React.ReactNode;
  if (a?.status === 'active') {
    body = (
      <>
        <span>
          You are confirmed as <strong>{relationshipLabel(a.relationshipType).toLowerCase()}</strong> of {name}.
        </span>
        <button
          type="button"
          disabled={busy}
          className={secondary}
          onClick={() => run(() => withdrawAssociation(a.id), () => `You are no longer listed by ${name}.`)}
        >
          Leave
        </button>
      </>
    );
  } else if (a?.status === 'pending' && a.initiatedBy === 'institution') {
    body = (
      <>
        <span>
          {name} invited you to confirm you are its <strong>{relationshipLabel(a.relationshipType).toLowerCase()}</strong>.
        </span>
        <span className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy}
            className={primary}
            onClick={() => run(() => acceptInvite(a.id), () => `You are now confirmed by ${name}.`)}
          >
            Accept
          </button>
          <button
            type="button"
            disabled={busy}
            className={secondary}
            onClick={() => run(() => declineInvite(a.id), () => 'Invite declined.')}
          >
            Decline
          </button>
        </span>
      </>
    );
  } else if (a?.status === 'pending') {
    body = (
      <>
        <span>
          Your request to join as <strong>{relationshipLabel(a.relationshipType).toLowerCase()}</strong> is waiting for {name}.
        </span>
        <button
          type="button"
          disabled={busy}
          className={secondary}
          onClick={() => run(() => withdrawAssociation(a.id), () => 'Request cancelled.')}
        >
          Cancel request
        </button>
      </>
    );
  } else if (!state.eligible) {
    body = (
      <span>
        Studied or work at {name}? Linking with an institution is for people aged 18 and over.{' '}
        <Link href="/profile-setup" className={`font-semibold text-indigo-700 hover:underline ${focus}`}>
          Add your date of birth
        </Link>{' '}
        to ask to join.
      </span>
    );
  } else {
    body = (
      <>
        <span className="min-w-0">
          Studied or work at {name}? Ask them to confirm it.
          <span className="block text-xs text-slate-500">
            If they approve, they see your name, photo and how you are related. You can leave at any time.{' '}
            <Link href="/privacy" className={`underline ${focus}`}>
              Privacy notice
            </Link>
          </span>
        </span>
        <span className="flex flex-wrap items-center gap-2">
          <label className="sr-only" htmlFor="join-type">
            How you are related
          </label>
          <select
            id="join-type"
            value={type}
            onChange={(e) => setType(e.target.value as RelationshipType)}
            className={`min-h-[40px] rounded-lg border border-slate-300 bg-white px-2 text-sm text-slate-800 ${focus}`}
          >
            {RELATIONSHIP_TYPES.map((t) => (
              <option key={t} value={t}>
                {RELATIONSHIP_LABELS[t]}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={busy}
            className={primary}
            onClick={() => run(() => requestToJoin(slug, type), () => `Request sent. ${name} will be notified.`)}
          >
            {busy ? 'Sending…' : 'Ask to join'}
          </button>
        </span>
      </>
    );
  }

  return (
    <div className="space-y-2">
      <div className={bar}>{body}</div>
      {message ? (
        <p role="status" className="px-1 text-sm text-slate-700">
          {message}
        </p>
      ) : null}
    </div>
  );
}
