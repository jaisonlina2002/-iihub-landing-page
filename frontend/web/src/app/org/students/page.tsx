'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';

import AppShell from '@/shared/layout/AppShell';
import OrgWorkspace from '@/features/organization/components/OrgWorkspace';
import StudentDirectory from '@/features/organization/components/students/StudentDirectory';
import { SkeletonLine, SkeletonRegion } from '@/shared/ui/Skeleton';
import {
  RELATIONSHIP_LABELS,
  RELATIONSHIP_TYPES,
  approveAssociation,
  associationError,
  changeRelationshipType,
  fetchCandidates,
  fetchDirectory,
  inviteToConfirm,
  rejectAssociation,
  relationshipLabel,
  removeAssociation,
  type Candidate,
  type DirectoryEntry,
  type RelationshipType,
} from '@/features/organization/api/associations';
import { formatDate } from '@/features/organization/status';
import { errorStatus } from '@/shared/api-client/client';
import VerifiedTick from '@/shared/ui/VerifiedTick';

const card = 'rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]';
const focus =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600';
const smallButton = `inline-flex min-h-[40px] items-center rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60 ${focus}`;
const primaryButton = `inline-flex min-h-[40px] items-center rounded-lg bg-indigo-600 px-3 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60 ${focus}`;
const dangerButton = `inline-flex min-h-[40px] items-center rounded-lg bg-rose-600 px-3 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-60 ${focus}`;
const selectClass = `min-h-[40px] rounded-lg border border-slate-300 bg-white px-2 text-xs text-slate-800 ${focus}`;
const formatNumber = (n: number) => n.toLocaleString('en-IN');

type Tab = 'directory' | 'active' | 'requests' | 'candidates';

const TABS: { key: Tab; label: string }[] = [
  { key: 'directory', label: 'Student Directory' },
  { key: 'active', label: 'All confirmed' },
  { key: 'requests', label: 'Requests' },
  { key: 'candidates', label: 'From profiles' },
];

/**
 * The institution's Students directory (Institution Workspace step 3).
 *
 *   Student Directory  confirmed students, scholars and alumni (no faculty):
 *                  filter by department, academic year and search; set each
 *                  person's department, course and admission year
 *   All confirmed  every confirmed association; filter by type, change a type, remove
 *   Requests       people asking to join (approve / reject) and the
 *                  institution's own invites still waiting (cancel)
 *   From profiles  people who name the institution in their education but are
 *                  not confirmed: invite them to confirm
 *
 * Every association is consented: the person asked, or accepted an invite. The
 * list shows only what they agreed to share (name, photo, type).
 */
export default function OrgStudentsPage() {
  const [tab, setTab] = useState<Tab>('directory');
  const [counts, setCounts] = useState<{ active: number; pending: number } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // The header counts (from the counters table) whichever tab opens first.
  useEffect(() => {
    let cancelled = false;
    fetchDirectory({ status: 'pending' })
      .then((data) => !cancelled && setCounts(data.counts))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <AppShell variant="org">
      <OrgWorkspace>
        <header className={`${card} p-5 sm:p-6`}>
          <h1 className="font-heading text-2xl font-extrabold tracking-tight text-slate-900">Students</h1>
          <p className="mt-1 text-sm text-slate-600">
            Students, alumni, faculty and scholars who confirmed their link with your institution. Each one either asked to
            join and you approved, or accepted your invite.
          </p>
          {counts ? (
            <dl className="mt-4 flex flex-wrap gap-6">
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">Confirmed</dt>
                <dd className="font-heading text-3xl font-extrabold tabular-nums text-slate-900">{formatNumber(counts.active)}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">Waiting</dt>
                <dd className="font-heading text-3xl font-extrabold tabular-nums text-slate-900">{formatNumber(counts.pending)}</dd>
              </div>
            </dl>
          ) : null}
        </header>

        {notice ? (
          <p role="status" className={`${card} p-4 text-sm text-slate-800`}>
            {notice}
          </p>
        ) : null}

        <section className={`${card} p-5 sm:p-6`}>
          <div role="tablist" aria-label="Students" className="flex flex-wrap gap-2 border-b border-slate-100 pb-3">
            {TABS.map((t) => (
              <button
                key={t.key}
                type="button"
                role="tab"
                id={`tab-${t.key}`}
                aria-selected={tab === t.key}
                aria-controls={`panel-${t.key}`}
                onClick={() => {
                  setTab(t.key);
                  setNotice(null);
                }}
                className={`min-h-[40px] rounded-full px-4 text-sm font-semibold ${
                  tab === t.key ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                } ${focus}`}
              >
                {t.label}
                {t.key === 'requests' && counts && counts.pending > 0 ? ` (${formatNumber(counts.pending)})` : ''}
              </button>
            ))}
          </div>

          <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className="pt-3">
            {tab === 'directory' ? (
              <StudentDirectory onNotice={setNotice} />
            ) : tab === 'active' ? (
              <ActivePanel onCounts={setCounts} onNotice={setNotice} />
            ) : tab === 'requests' ? (
              <RequestsPanel onCounts={setCounts} onNotice={setNotice} />
            ) : (
              <CandidatesPanel onNotice={setNotice} onInvited={() => setCounts((c) => (c ? { ...c, pending: c.pending + 1 } : c))} />
            )}
          </div>
        </section>
      </OrgWorkspace>
    </AppShell>
  );
}

/* ------------------------------------------------------------------ shared */

interface PanelProps {
  onCounts: (counts: { active: number; pending: number }) => void;
  onNotice: (message: string | null) => void;
}

function loadError(e: unknown): string {
  const status = errorStatus(e);
  return status === 401 || status === 403
    ? 'Please sign in to your institution account.'
    : 'This list could not be loaded. Please try again.';
}

/** One directory list (by status and type), with keyset "Show more". */
function useDirectory(status: 'active' | 'pending', type: RelationshipType | null, onCounts: PanelProps['onCounts']) {
  const [rows, setRows] = useState<DirectoryEntry[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    (after: string | null) => {
      setLoading(true);
      setError(null);
      fetchDirectory({ status, type, cursor: after })
        .then((data) => {
          onCounts(data.counts);
          setRows((current) => (after ? [...current, ...data.associations] : data.associations));
          setCursor(data.nextCursor);
        })
        .catch((e: unknown) => setError(loadError(e)))
        .finally(() => setLoading(false));
    },
    [status, type, onCounts],
  );

  useEffect(() => load(null), [load]);
  return { rows, setRows, cursor, loading, error, load };
}

function ListState({
  error,
  loading,
  empty,
  emptyText,
  cursor,
  onRetry,
  onMore,
}: {
  error: string | null;
  loading: boolean;
  empty: boolean;
  emptyText: string;
  cursor: string | null;
  onRetry: () => void;
  onMore: () => void;
}) {
  if (error) {
    return (
      <div className="mt-3 space-y-3">
        <p role="alert" className="text-sm text-rose-700">{error}</p>
        {error.startsWith('Please sign in') ? (
          <Link href="/org/login" className={`inline-flex rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white ${focus}`}>
            Institution sign in
          </Link>
        ) : (
          <button type="button" onClick={onRetry} className={smallButton}>
            Try again
          </button>
        )}
      </div>
    );
  }
  return (
    <>
      {!loading && empty ? <p className="mt-3 text-sm text-slate-600">{emptyText}</p> : null}
      {loading ? <RowsSkeleton /> : null}
      {cursor && !loading ? (
        <button type="button" onClick={onMore} className={`mt-3 ${smallButton}`}>
          Show more
        </button>
      ) : null}
    </>
  );
}

function PersonName({ person }: { person: { fullName: string; username: string; verified?: boolean } }) {
  return (
    <span className="flex items-center gap-1">
      {person.username ? (
        <Link href={`/profile/${encodeURIComponent(person.username)}`} className={`text-sm font-semibold text-slate-900 hover:underline ${focus}`}>
          {person.fullName}
        </Link>
      ) : (
        <span className="text-sm font-semibold text-slate-900">{person.fullName}</span>
      )}
      {person.verified ? <VerifiedTick /> : null}
    </span>
  );
}

function TypeSelect({
  value,
  onChange,
  label,
}: {
  value: RelationshipType;
  onChange: (type: RelationshipType) => void;
  label: string;
}) {
  return (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value as RelationshipType)} className={selectClass}>
      {RELATIONSHIP_TYPES.map((type) => (
        <option key={type} value={type}>
          {RELATIONSHIP_LABELS[type]}
        </option>
      ))}
    </select>
  );
}

/* ------------------------------------------------------------------ active */

function ActivePanel({ onCounts, onNotice }: PanelProps) {
  const [type, setType] = useState<RelationshipType | null>(null);
  const { rows, setRows, cursor, loading, error, load } = useDirectory('active', type, onCounts);
  const [editing, setEditing] = useState<{ id: string; type: RelationshipType } | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const saveType = async (row: DirectoryEntry, next: RelationshipType) => {
    setBusy(row.id);
    onNotice(null);
    try {
      const updated = await changeRelationshipType(row.id, next);
      setRows((current) =>
        current
          .map((r) => (r.id === row.id ? { ...r, relationshipType: updated.relationshipType } : r))
          // Under a type filter, a row that no longer matches leaves the list.
          .filter((r) => !type || r.relationshipType === type),
      );
      onNotice(`${row.person.fullName} is now listed as ${relationshipLabel(next).toLowerCase()}. They have been told.`);
      setEditing(null);
    } catch (e) {
      onNotice(associationError(e, 'The type could not be changed. Please try again.'));
    } finally {
      setBusy(null);
    }
  };

  const remove = async (row: DirectoryEntry) => {
    setBusy(row.id);
    onNotice(null);
    try {
      await removeAssociation(row.id);
      setRows((current) => current.filter((r) => r.id !== row.id));
      onNotice(`${row.person.fullName} was removed. They have been told.`);
      load(null);
    } catch (e) {
      onNotice(associationError(e, 'That association could not be removed. Please try again.'));
    } finally {
      setBusy(null);
      setConfirming(null);
    }
  };

  return (
    <div>
      <label className="flex items-center gap-2 text-xs font-semibold text-slate-600">
        Type
        <select
          value={type ?? ''}
          onChange={(e) => setType((e.target.value || null) as RelationshipType | null)}
          className={selectClass}
        >
          <option value="">All types</option>
          {RELATIONSHIP_TYPES.map((t) => (
            <option key={t} value={t}>
              {RELATIONSHIP_LABELS[t]}
            </option>
          ))}
        </select>
      </label>

      <ul className="mt-2 divide-y divide-slate-100">
        {rows.map((row) => (
          <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div className="min-w-0">
              <PersonName person={row.person} />
              <p className="text-xs text-slate-600">
                {relationshipLabel(row.relationshipType)} · confirmed {formatDate(row.updatedAt)}
              </p>
            </div>
            {editing?.id === row.id ? (
              <div className="flex flex-wrap items-center gap-2">
                <TypeSelect
                  label={`New type for ${row.person.fullName}`}
                  value={editing.type}
                  onChange={(t) => setEditing({ id: row.id, type: t })}
                />
                <button
                  type="button"
                  disabled={busy === row.id || editing.type === row.relationshipType}
                  onClick={() => saveType(row, editing.type)}
                  className={primaryButton}
                >
                  {busy === row.id ? 'Saving…' : 'Save'}
                </button>
                <button type="button" onClick={() => setEditing(null)} className={smallButton}>
                  Cancel
                </button>
              </div>
            ) : confirming === row.id ? (
              <div className="flex flex-wrap items-center gap-2" role="group" aria-label={`Remove ${row.person.fullName}?`}>
                <span className="text-xs text-slate-700">Remove? They will be told.</span>
                <button type="button" disabled={busy === row.id} onClick={() => remove(row)} className={dangerButton}>
                  {busy === row.id ? 'Removing…' : 'Remove'}
                </button>
                <button type="button" onClick={() => setConfirming(null)} className={smallButton}>
                  Cancel
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setEditing({ id: row.id, type: row.relationshipType })}
                  className={smallButton}
                  aria-label={`Change type for ${row.person.fullName}`}
                >
                  Change type
                </button>
                <button
                  type="button"
                  onClick={() => setConfirming(row.id)}
                  className={smallButton}
                  aria-label={`Remove ${row.person.fullName}`}
                >
                  Remove
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
      <ListState
        error={error}
        loading={loading}
        empty={rows.length === 0}
        emptyText={
          type
            ? `No one confirmed as ${relationshipLabel(type).toLowerCase()} yet.`
            : 'No confirmed students yet. Approve requests, or invite people from their profiles.'
        }
        cursor={cursor}
        onRetry={() => load(null)}
        onMore={() => load(cursor)}
      />
    </div>
  );
}

/* ---------------------------------------------------------------- requests */

function RequestsPanel({ onCounts, onNotice }: PanelProps) {
  const { rows, setRows, cursor, loading, error, load } = useDirectory('pending', null, onCounts);
  const [busy, setBusy] = useState<string | null>(null);

  const act = async (row: DirectoryEntry, action: 'approve' | 'reject' | 'cancel') => {
    setBusy(row.id);
    onNotice(null);
    try {
      if (action === 'approve') await approveAssociation(row.id);
      else if (action === 'reject') await rejectAssociation(row.id);
      else await removeAssociation(row.id);
      setRows((current) => current.filter((r) => r.id !== row.id));
      onNotice(
        action === 'approve'
          ? `${row.person.fullName} is confirmed as ${relationshipLabel(row.relationshipType).toLowerCase()}.`
          : action === 'reject'
            ? `${row.person.fullName}'s request was declined.`
            : `Your invite to ${row.person.fullName} was cancelled.`,
      );
      load(null);
    } catch (e) {
      onNotice(associationError(e, 'That could not be done. Please try again.'));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div>
      <ul className="divide-y divide-slate-100">
        {rows.map((row) => {
          const theyAsked = row.initiatedBy === 'student';
          return (
            <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="min-w-0">
                <PersonName person={row.person} />
                <p className="text-xs text-slate-600">
                  {theyAsked
                    ? `Asked to join as ${relationshipLabel(row.relationshipType).toLowerCase()}`
                    : `Invited as ${relationshipLabel(row.relationshipType).toLowerCase()} · waiting for them`}{' '}
                  · {formatDate(row.createdAt)}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {theyAsked ? (
                  <>
                    <button
                      type="button"
                      disabled={busy === row.id}
                      onClick={() => act(row, 'approve')}
                      className={primaryButton}
                      aria-label={`Approve ${row.person.fullName}`}
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      disabled={busy === row.id}
                      onClick={() => act(row, 'reject')}
                      className={smallButton}
                      aria-label={`Decline ${row.person.fullName}`}
                    >
                      Decline
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    disabled={busy === row.id}
                    onClick={() => act(row, 'cancel')}
                    className={smallButton}
                    aria-label={`Cancel invite to ${row.person.fullName}`}
                  >
                    Cancel invite
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      <ListState
        error={error}
        loading={loading}
        empty={rows.length === 0}
        emptyText="No requests waiting. When someone asks to join from your page, or you invite someone, it shows here."
        cursor={cursor}
        onRetry={() => load(null)}
        onMore={() => load(cursor)}
      />
    </div>
  );
}

/* -------------------------------------------------------------- candidates */

function candidateLine(person: Candidate): string {
  const years =
    person.startYear || person.endYear
      ? `${person.startYear ?? '?'}–${person.current ? 'present' : (person.endYear ?? '?')}`
      : null;
  return [person.title, years].filter(Boolean).join(' · ') || (person.current ? 'Studying here' : 'Studied here');
}

function CandidatesPanel({ onNotice, onInvited }: { onNotice: PanelProps['onNotice']; onInvited: () => void }) {
  const [rows, setRows] = useState<Candidate[]>([]);
  const [types, setTypes] = useState<Record<string, RelationshipType>>({});
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback((after: string | null) => {
    setLoading(true);
    setError(null);
    fetchCandidates(after)
      .then((data) => {
        setRows((current) => (after ? [...current, ...data.people] : data.people));
        setCursor(data.nextCursor);
      })
      .catch((e: unknown) => setError(loadError(e)))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => load(null), [load]);

  const invite = async (person: Candidate) => {
    const type = types[person.userId] ?? person.suggestedType;
    setBusy(person.userId);
    onNotice(null);
    try {
      await inviteToConfirm(person.userId, type);
      setRows((current) => current.filter((p) => p.userId !== person.userId));
      onInvited();
      onNotice(`${person.fullName} was invited to confirm as ${relationshipLabel(type).toLowerCase()}.`);
    } catch (e) {
      onNotice(associationError(e, 'The invite could not be sent. Please try again.'));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div>
      <p className="text-xs text-slate-500">
        People with a public profile who list your institution in their education. Only adults are shown. They choose
        whether to accept.
      </p>
      <ul className="mt-2 divide-y divide-slate-100">
        {rows.map((person) => (
          <li key={person.userId} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div className="min-w-0">
              <PersonName person={person} />
              <p className="text-xs text-slate-600">{candidateLine(person)}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <TypeSelect
                label={`Type for ${person.fullName}`}
                value={types[person.userId] ?? person.suggestedType}
                onChange={(t) => setTypes((current) => ({ ...current, [person.userId]: t }))}
              />
              <button
                type="button"
                disabled={busy === person.userId}
                onClick={() => invite(person)}
                className={primaryButton}
                aria-label={`Invite ${person.fullName}`}
              >
                {busy === person.userId ? 'Inviting…' : 'Invite to confirm'}
              </button>
            </div>
          </li>
        ))}
      </ul>
      <ListState
        error={error}
        loading={loading}
        empty={rows.length === 0}
        emptyText="No one to invite right now. People appear here when they add your institution to their education."
        cursor={cursor}
        onRetry={() => load(null)}
        onMore={() => load(cursor)}
      />
    </div>
  );
}

function RowsSkeleton() {
  return (
    <SkeletonRegion label="Loading…" testId="students-skeleton" className="mt-2">
      <ul className="divide-y divide-slate-100">
        {[0, 1, 2].map((i) => (
          <li key={i} className="flex items-center justify-between gap-3 py-3">
            <div className="flex-1 space-y-1.5">
              <SkeletonLine className="h-3.5 w-2/5" />
              <SkeletonLine soft className="h-3 w-3/5" />
            </div>
            <SkeletonLine className="h-10 w-28 rounded-lg" />
          </li>
        ))}
      </ul>
    </SkeletonRegion>
  );
}
