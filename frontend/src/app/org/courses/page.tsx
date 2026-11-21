'use client';

import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import OrgShell from '@/features/organization/components/OrgShell';
import { useOrgSession } from '@/features/organization/components/org-session';
import {
  COURSE_DURATION_OPTIONS,
  COURSE_TYPE_LABELS,
  COURSE_TYPE_OPTIONS,
  createCourse,
  deleteCourse,
  listAcademic,
  updateCourse,
  type AcademicLists,
  type CourseDuration,
  type CourseRecord,
  type CourseType,
} from '@/features/organization/api/academic';
import { displayMessage } from '@/shared/api-client/user-message';

/**
 * Courses & programmes for an institution admin: list, add, edit and remove.
 * One programme has a name, a type and a duration; it may belong to one
 * department or be institution-wide. The list is capped at 200 rows, the type
 * and duration are the approved fixed sets, and the server enforces them.
 *
 * Institutions only — the API answers 403 for organisations, and this screen
 * shows a locked card instead of a form.
 */

const MAX_COURSES = 200;

const card = 'rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]';
const focus =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600';
const input = `min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 placeholder-slate-400 ${focus}`;
const label = 'mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500';
const smallFocus = focus;

export default function CoursesPage() {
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
            Courses &amp; programmes are managed by colleges and universities. Your organisation account cannot open this page.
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
    return <OrgShell><p className="text-center text-sm text-slate-500">Loading courses…</p></OrgShell>;
  }

  const full = lists.courses.length >= MAX_COURSES;
  const departmentName = new Map(lists.departments.map((d) => [d.id, d.name]));

  return (
    <OrgShell>
      <header className={`${card} p-5 sm:p-6`}>
        <h1 className="font-heading text-2xl font-extrabold tracking-tight text-slate-900">Courses &amp; programmes</h1>
        <p className="mt-1 text-sm text-slate-600">
          What this institution offers, listed publicly on its page. A programme may sit under one of your departments or be institution-wide.
        </p>
      </header>

      <AddCourseCard
        atLimit={full}
        count={lists.courses.length}
        departments={lists.departments}
        onAdded={() => setReload((n) => n + 1)}
      />

      <section className={`${card} p-5 sm:p-6`} aria-labelledby="course-list">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="course-list" className="font-heading text-lg font-bold text-slate-900">All programmes</h2>
          <p className="text-sm text-slate-500">
            {lists.courses.length} of {MAX_COURSES}
          </p>
        </div>
        {lists.courses.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">No programmes yet. Add the first one above.</p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-100">
            {lists.courses.map((course) => (
              <CourseRow
                key={course.id}
                course={course}
                departments={lists.departments}
                departmentName={departmentName}
                onChanged={() => setReload((n) => n + 1)}
              />
            ))}
          </ul>
        )}
      </section>
    </OrgShell>
  );
}

function Selectors({
  name,
  type,
  duration,
  departmentId,
  departments,
  onName,
  onType,
  onDuration,
  onDepartment,
  compact,
}: {
  name: string;
  type: CourseType;
  duration: CourseDuration;
  departmentId: string | null;
  departments: { id: string; code: string; name: string }[];
  onName: (v: string) => void;
  onType: (v: CourseType) => void;
  onDuration: (v: CourseDuration) => void;
  onDepartment: (v: string | null) => void;
  compact?: boolean;
}) {
  return (
    <div className={compact ? 'flex min-w-0 flex-1 flex-wrap items-center gap-2' : 'mt-3 flex flex-col gap-3 sm:flex-row'}>
      <div className={compact ? 'min-w-0 flex-1' : 'min-w-0 flex-1'}>
        {compact ? null : (
          <label htmlFor="course-name" className={label}>Programme name</label>
        )}
        <input
          id={compact ? undefined : 'course-name'}
          aria-label={compact ? 'Edit programme name' : 'Programme name'}
          value={name}
          onChange={(e) => onName(e.target.value)}
          placeholder="B.Tech Computer Science and Engineering"
          maxLength={120}
          required
          className={input}
        />
      </div>
      <div className={compact ? 'w-32' : 'sm:w-36'}>
        {compact ? null : (
          <label htmlFor="course-type" className={label}>Type</label>
        )}
        <select
          id={compact ? undefined : 'course-type'}
          aria-label={compact ? 'Edit type' : 'Type'}
          value={type}
          onChange={(e) => onType(e.target.value as CourseType)}
          className={input}
        >
          {COURSE_TYPE_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
      </div>
      <div className={compact ? 'w-28' : 'sm:w-32'}>
        {compact ? null : (
          <label htmlFor="course-duration" className={label}>Duration</label>
        )}
        <select
          id={compact ? undefined : 'course-duration'}
          aria-label={compact ? 'Edit duration' : 'Duration'}
          value={duration}
          onChange={(e) => onDuration(e.target.value as CourseDuration)}
          className={input}
        >
          {COURSE_DURATION_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>{o.value}</option>
          ))}
        </select>
      </div>
      <div className={compact ? 'w-44' : 'sm:w-52'}>
        {compact ? null : (
          <label htmlFor="course-department" className={label}>Department</label>
        )}
        <select
          id={compact ? undefined : 'course-department'}
          aria-label={compact ? 'Edit department' : 'Department'}
          value={departmentId ?? ''}
          onChange={(e) => onDepartment(e.target.value === '' ? null : e.target.value)}
          className={input}
        >
          <option value="">Institution-wide</option>
          {departments.map((d) => (
            <option key={d.id} value={d.id}>{d.code} — {d.name}</option>
          ))}
        </select>
      </div>
    </div>
  );
}

function AddCourseCard({
  atLimit,
  count,
  departments,
  onAdded,
}: {
  atLimit: boolean;
  count: number;
  departments: { id: string; code: string; name: string }[];
  onAdded: () => void;
}) {
  const [name, setName] = useState('');
  const [type, setType] = useState<CourseType>('degree');
  const [duration, setDuration] = useState<CourseDuration>('4 years');
  const [departmentId, setDepartmentId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await createCourse({ name: name.trim(), type, duration, departmentId });
      setName('');
      setDepartmentId(null);
      onAdded();
    } catch (err) {
      setError(displayMessage(err, 'Something went wrong. Please try again.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className={`${card} p-5 sm:p-6`} aria-labelledby="course-add">
      <h2 id="course-add" className="font-heading text-lg font-bold text-slate-900">Add a programme</h2>
      {atLimit ? (
        <p className="mt-2 text-sm text-slate-600">You have {count} of {MAX_COURSES} programmes — the list is full.</p>
      ) : (
        <>
          <Selectors
            name={name}
            type={type}
            duration={duration}
            departmentId={departmentId}
            departments={departments}
            onName={setName}
            onType={setType}
            onDuration={setDuration}
            onDepartment={setDepartmentId}
          />
          <div className="mt-3 flex items-center justify-between gap-3">
            {error ? (
              <p role="alert" className="text-sm font-medium text-rose-700">{error}</p>
            ) : (
              <span />
            )}
            <button
              type="submit"
              disabled={busy}
              className={`min-h-[44px] shrink-0 rounded-xl bg-indigo-600 px-5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60 ${smallFocus}`}
            >
              {busy ? 'Adding…' : 'Add'}
            </button>
          </div>
        </>
      )}
    </form>
  );
}

function CourseRow({
  course,
  departments,
  departmentName,
  onChanged,
}: {
  course: CourseRecord;
  departments: { id: string; code: string; name: string }[];
  departmentName: Map<string, string>;
  onChanged: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [name, setName] = useState(course.name);
  const [type, setType] = useState<CourseType>(course.type);
  const [duration, setDuration] = useState<CourseDuration>(course.duration);
  const [departmentId, setDepartmentId] = useState<string | null>(course.departmentId);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await updateCourse(course.id, { name: name.trim(), type, duration, departmentId });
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
      await deleteCourse(course.id);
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
        <Selectors
          compact
          name={name}
          type={type}
          duration={duration}
          departmentId={departmentId}
          departments={departments}
          onName={setName}
          onType={setType}
          onDuration={setDuration}
          onDepartment={setDepartmentId}
        />
        <div className="mt-2 flex items-center gap-2">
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

  const department = course.departmentId ? departmentName.get(course.departmentId) ?? null : null;

  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
      <div className="min-w-0">
        <p className="break-words text-sm font-semibold text-slate-900">{course.name}</p>
        <p className="mt-0.5 text-xs text-slate-500">
          {COURSE_TYPE_LABELS[course.type]} · {course.duration} · {department ?? 'Institution-wide'}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {confirming ? (
          <>
            <span className="text-sm text-slate-600">Remove this programme?</span>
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
