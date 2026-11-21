'use client';

import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';

import OrgShell from '@/features/organization/components/OrgShell';
import { displayMessage } from '@/shared/api-client/user-message';
import {
  listInvitations,
  revokeInvitation,
  sendInvitation,
  type Invitation,
  type InviteRole,
} from '@/features/organization/invitations';

const card = 'rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]';
const focus =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600';
const primaryButton = `inline-flex min-h-[44px] items-center justify-center rounded-xl bg-indigo-600 px-5 text-sm font-semibold text-white shadow-md shadow-indigo-600/25 transition-colors hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60 ${focus}`;
const field = `min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-4 text-sm text-slate-900 ${focus}`;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function InviteTeamPage() {
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<InviteRole>('member');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [items, setItems] = useState<Invitation[]>([]);

  useEffect(() => {
    listInvitations()
      .then(setItems)
      .catch(() => setItems([]));
  }, []);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const value = email.trim().toLowerCase();
    if (!EMAIL_RE.test(value)) {
      setError('Enter a valid email address.');
      return;
    }
    setBusy(true);
    try {
      await sendInvitation(value, role);
      setItems(await listInvitations());
      setEmail('');
      setNotice(`Invitation saved for ${value}.`);
    } catch (err) {
      setError(displayMessage(err, 'Could not send the invitation.'));
    } finally {
      setBusy(false);
    }
  }

  async function onRevoke(id: string) {
    setError(null);
    try {
      await revokeInvitation(id);
      setItems(await listInvitations());
    } catch {
      setError('Could not revoke the invitation.');
    }
  }

  return (
    <OrgShell>
    <div className="max-w-2xl">
      <Link href="/org/dashboard" className={`text-sm font-semibold text-indigo-700 hover:underline ${focus}`}>
        &larr; Back to the dashboard
      </Link>
      <h1 className="font-heading mt-4 text-2xl font-extrabold text-slate-900">Invite your team</h1>

      <p className="mt-4 rounded-xl bg-amber-50 px-4 py-2.5 text-sm font-medium text-amber-900">
        Preview only: invitations are not emailed yet.
      </p>

      <form onSubmit={onSubmit} className={`${card} mt-5 space-y-4 p-5`} noValidate>
        <div>
          <label htmlFor="invite-email" className="text-sm font-semibold text-slate-800">
            Email
          </label>
          <input
            id="invite-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={`${field} mt-1`}
            placeholder="name@company.com"
            aria-invalid={!!error}
            aria-describedby={error ? 'invite-error' : undefined}
          />
        </div>
        <div>
          <label htmlFor="invite-role" className="text-sm font-semibold text-slate-800">
            Role
          </label>
          <select
            id="invite-role"
            value={role}
            onChange={(e) => setRole(e.target.value as InviteRole)}
            className={`${field} mt-1`}
          >
            <option value="member">Member</option>
            <option value="admin">Admin</option>
          </select>
        </div>
        {error ? (
          <p id="invite-error" role="alert" className="text-sm font-medium text-rose-700">
            {error}
          </p>
        ) : null}
        {notice ? (
          <p role="status" className="text-sm font-medium text-emerald-700">
            {notice}
          </p>
        ) : null}
        <button type="submit" disabled={busy} className={primaryButton}>
          {busy ? 'Sending…' : 'Send invitation'}
        </button>
      </form>

      <section className={`${card} mt-5 p-5`} aria-labelledby="pending-heading">
        <h2 id="pending-heading" className="font-heading text-base font-bold text-slate-900">
          Pending invitations
        </h2>
        {items.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">No pending invitations.</p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-100">
            {items.map((i) => (
              <li key={i.id} className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-900">{i.email}</p>
                  <p className="text-xs capitalize text-slate-500">{i.role}</p>
                </div>
                <button
                  type="button"
                  onClick={() => onRevoke(i.id)}
                  className={`min-h-[40px] rounded-lg px-3 text-sm font-semibold text-rose-700 hover:bg-rose-50 ${focus}`}
                >
                  Revoke
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
    </OrgShell>
  );
}