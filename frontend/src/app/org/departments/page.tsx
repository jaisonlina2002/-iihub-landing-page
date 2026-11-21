'use client';

import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import OrgShell from '@/features/organization/components/OrgShell';
import { useOrgSession } from '@/features/organization/components/org-session';
import {
  createDepartment,
  deleteDepartment,
  listAcademic,
  updateDepartment,
  type AcademicLists,
  type DepartmentRecord,
} from '@/features/organization/api/academic';
import { displayMessage } from '@/shared/api-client/user-message';

/**
 * Departments for an institution admin: list, add, rename and remove. The
 * code is unique per institution (the server answers 409 on a clash) and the
 * list is capped at 50 rows. Removing a department does not remove its
 * courses: they become institution-wide.
 *
 * Institutions only — the API answers 403 for organisations, and this screen
 * shows a locked card instead of a form.
 */

const MAX_DEPARTMENTS = 50;

const card = 'rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]';
const focus =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600';
const input = `min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 placeholder-slate-400 ${focus}`;
const smallFocus = focus;

export default function DepartmentsPage() {
  const session = useOrgSession();
  const [lists, setLists] = useState<AcademicLists | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    // Institutions only; organisations never hit the API at all.
    if (session.status !== 'ready' || session.kind !== 'institution') return;
    let cancelled = false;
    listAcademic()
      .then((data) => !cancelled && (setLists(data), setLoadError(null)))
      .catch((error: unknown) => {
        if (!cancelled) {
          setLoadError(displayMessage(error, 'Something went wrong. Please try again.'));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [reload, session.status, session.kind]);

  if (session.status === 'loading') {
    return <OrgShell><p className="text-center text-sm text-slate-500">Loading…</p></OrgShell>;
  }

  if (session.kind === 'organization') {
    return (
      <OrgShell>
        <section className={`${card} space-y-3 p-6 text-center`}>
          <h1 className="font-heading text-xl font-bold text-slate-900">Institutions only</h1>
          <p className="text-sm text-slate-600">
            Departments are managed by colleges and universities. Your organisation account cannot open this page.
          </p>
          <Link href="/org/dashboard" className="inline-block rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700">
            Dashboard
          </Link>
        </section>
      </OrgShell>
    );
  }

  if (loadError) {
    return (
      <OrgShell>
        <section className={`${card} space-y-4 p-6 text-center`}>
          <p role="alert" className="text-sm font-medium text-rose-700">{loadError}</p>
          <button
            type="button"
            onClick={() => setReload((n) => n + 1)}
            className="rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            Try again
          </button>
        </section>
      </OrgShell>
    );
  }

  if (!lists) {
    return <OrgShell><p className="text-center text-sm text-slate-500">Loading departments…</p></OrgShell>;
  }

  const full = lists.departments.length >= MAX_DEPARTMENTS;

  return (
    <OrgShell>
      <header className={`${card} p-5 sm:p-6`}>
        <h1 className="font-heading text-2xl font-extrabold tracking-tight text-slate-900">Departments</h1>
        <p className="mt-1 text-sm text-slate-600">
          The departments this institution runs. Removing one leaves its courses untouched — they become institution-wide.
        </p>
      </header>

      <AddDepartmentCard
        atLimit={full}
        count={lists.departments.length}
        onAdded={() => setReload((n) => n + 1)}
      />

      <section className={`${card} p-5 sm:p-6`} aria-labelledby="dept-list">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="dept-list" className="font-heading text-lg font-bold text-slate-900">All departments</h2>
          <p className="text-sm text-slate-500">
            {lists.departments.length} of {MAX_DEPARTMENTS}
          </p>
        </div>
        {lists.departments.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">No departments yet. Add the first one above.</p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-100">
            {lists.departments.map((department) => (
              <DepartmentRow key={department.id} department={department} onChanged={() => setReload((n) => n + 1)} />
            ))}
          </ul>
        )}
      </section>
    </OrgShell>
  );
}

function AddDepartmentCard({ atLimit, count, onAdded }: { atLimit: boolean; count: number; onAdded: () => void }) {
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await createDepartment({ code: code.trim().toUpperCase(), name: name.trim() });
      setCode('');
      setName('');
      onAdded();
    } catch (err) {
      setError(displayMessage(err, 'Something went wrong. Please try again.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className={`${card} p-5 sm:p-6`} aria-labelledby="dept-add">
      <h2 id="dept-add" className="font-heading text-lg font-bold text-slate-900">Add a department</h2>
      {atLimit ? (
        <p className="mt-2 text-sm text-slate-600">You have {count} of {MAX_DEPARTMENTS} departments — the list is full.</p>
      ) : (
        <>
          <div className="mt-3 flex flex-col gap-3 sm:flex-row">
            <div className="sm:w-36">
              <label htmlFor="dept-code" className="sr-only">Code</label>
              <input
                id="dept-code"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="CSE"
                maxLength={20}
                required
                className={`${input} font-mono uppercase`}
              />
            </div>
            <input
              aria-label="Department name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Computer Science and Engineering"
              maxLength={100}
              required
              className={`${input} flex-1`}
            />
            <button
              type="submit"
              disabled={busy}
              className={`min-h-[44px] rounded-xl bg-indigo-600 px-5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60 ${smallFocus}`}
            >
              {busy ? 'Adding…' : 'Add'}
            </button>
          </div>
          {error ? (
            <p role="alert" className="mt-2 text-sm font-medium text-rose-700">{error}</p>
          ) : null}
        </>
      )}
    </form>
  );
}

function DepartmentRow({ department, onChanged }: { department: DepartmentRecord; onChanged: () => void }) {
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [code, setCode] = useState(department.code);
  const [name, setName] = useState(department.name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await updateDepartment(department.id, { code: code.trim().toUpperCase(), name: name.trim() });
      setEditing(false);
      onChanged();
    } catch (err) {
      setError(displayMessage(err, 'Something went wrong. Please try again.'));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await deleteDepartment(department.id);
      onChanged();
    } catch (err) {
      setError(displayMessage(err, 'Something went wrong. Please try again.'));
    } finally {
      setBusy(false);
    }
  }

  if (editing) {
    return (
      <li className="py-3">
        <div className="flex flex-wrap items-center gap-2">
          <input
            aria-label="Edit code"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            maxLength={20}
            className={`${input} w-28 font-mono uppercase`}
          />
          <input
            aria-label="Edit department name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={100}
            className={`${input} min-w-0 flex-1`}
          />
          <button type="button" onClick={save} disabled={busy} className={`min-h-[40px] rounded-xl bg-indigo-600 px-4 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60 ${smallFocus}`}>
            {busy ? 'Saving…' : 'Save'}
          </button>
          <button type="button" onClick={() => setEditing(false)} disabled={busy} className={`min-h-[40px] rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 ${smallFocus}`}>
            Cancel
          </button>
        </div>
        {error ? <p role="alert" className="mt-2 text-sm font-medium text-rose-700">{error}</p> : null}
      </li>
    );
  }

  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
      <div className="flex min-w-0 items-center gap-3">
        <span className="inline-flex min-w-[3.5rem] justify-center rounded-md bg-slate-100 px-2 py-1 font-mono text-xs font-bold text-slate-700">{department.code}</span>
        <span className="break-words text-sm font-semibold text-slate-900">{department.name}</span>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {confirming ? (
          <>
            <span className="text-sm text-slate-600">Its courses become institution-wide.</span>
            <button type="button" onClick={remove} disabled={busy} className={`min-h-[40px] rounded-xl border border-rose-300 bg-rose-50 px-4 text-sm font-semibold text-rose-700 hover:bg-rose-100 ${smallFocus}`}>
              {busy ? 'Removing…' : 'Confirm remove'}
            </button>
            <button type="button" onClick={() => setConfirming(false)} disabled={busy} className={`min-h-[40px] rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 ${smallFocus}`}>
              Cancel
            </button>
          </>
        ) : (
          <>
            <button type="button" onClick={() => setEditing(true)} className={`min-h-[40px] rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 ${smallFocus}`}>
              Edit
            </button>
            <button type="button" onClick={() => setConfirming(true)} className={`min-h-[40px] rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 ${smallFocus}`}>
              Remove
            </button>
          </>
        )}
      </div>
      {error ? <p role="alert" className="basis-full text-sm font-medium text-rose-700">{error}</p> : null}
    </li>
  );
}
