'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useOrgSession } from '@/features/organization/components/org-session';
import {
  COURSE_DURATION_OPTIONS,
  COURSE_LEVEL_LABELS,
  COURSE_LEVELS,
  COURSE_TYPE_LABELS,
  COURSE_TYPE_OPTIONS,
  createCourse,
  createDepartment,
  deleteCourse,
  deleteDepartment,
  listAcademic,
  updateCourse,
  updateDepartment,
  type AcademicLists,
  type CourseDuration,
  type CourseLevel,
  type CourseRecord,
  type CourseType,
  type DepartmentRecord,
} from '@/features/organization/api/academic';
import { displayMessage } from '@shared/api/user-message';

/**
 * The institution's academic editors, shared by the Departments page and a
 * department's own page: add / rename / remove a department, and add / edit /
 * remove a course (name, UG-PG-Doctorate level, type, duration, department).
 * The server enforces every rule (caps, codes, levels, ownership).
 */

export const MAX_DEPARTMENTS = 50;
export const MAX_COURSES = 200;

export const card = 'rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]';
export const focus =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600';
const input = `min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 placeholder-slate-400 ${focus}`;
const label = 'mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500';
const primary = `min-h-[40px] rounded-xl bg-indigo-600 px-4 text-sm font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60 ${focus}`;
const secondary = `min-h-[40px] rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 ${focus}`;
const danger = `min-h-[40px] rounded-xl border border-rose-300 bg-rose-50 px-4 text-sm font-semibold text-rose-700 hover:bg-rose-100 ${focus}`;

const messageOf = (err: unknown) => (displayMessage(err, 'Something went wrong. Please try again.'));

/** Both lists, loaded once the session is known to be an institution's. */
export function useAcademicLists() {
  const session = useOrgSession();
  const [lists, setLists] = useState<AcademicLists | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    // Institutions only; organisations never hit the API at all.
    if (session.status !== 'ready' || session.kind !== 'institution') return;
    let cancelled = false;
    listAcademic()
      .then((data) => !cancelled && (setLists(data), setError(null)))
      .catch((err: unknown) => {
        if (!cancelled) setError(messageOf(err));
      });
    return () => {
      cancelled = true;
    };
  }, [reload, session.status, session.kind]);

  return { session, lists, error, refresh: () => setReload((n) => n + 1) };
}

/* ------------------------------------------------------------ departments */

export function AddDepartmentCard({ atLimit, count, onAdded }: { atLimit: boolean; count: number; onAdded: () => void }) {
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
      setError(messageOf(err));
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
            <button type="submit" disabled={busy} className={`${primary} min-h-[44px] px-5`}>
              {busy ? 'Adding…' : 'Add'}
            </button>
          </div>
          {error ? <p role="alert" className="mt-2 text-sm font-medium text-rose-700">{error}</p> : null}
        </>
      )}
    </form>
  );
}

/** A department's name and code with Edit / Remove (its courses become institution-wide on remove). */
export function DepartmentHeader({
  department,
  onChanged,
  onRemoved,
}: {
  department: DepartmentRecord;
  onChanged: () => void;
  onRemoved: () => void;
}) {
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
      setError(messageOf(err));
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
      onRemoved();
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  }

  if (editing) {
    return (
      <div>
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
          <button type="button" onClick={save} disabled={busy} className={primary}>
            {busy ? 'Saving…' : 'Save'}
          </button>
          <button type="button" onClick={() => setEditing(false)} disabled={busy} className={secondary}>
            Cancel
          </button>
        </div>
        {error ? <p role="alert" className="mt-2 text-sm font-medium text-rose-700">{error}</p> : null}
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <div className="flex min-w-0 items-center gap-3">
        <span className="inline-flex min-w-[3.5rem] justify-center rounded-md bg-slate-100 px-2 py-1 font-mono text-xs font-bold text-slate-700">
          {department.code}
        </span>
        <h1 className="font-heading break-words text-2xl font-extrabold tracking-tight text-slate-900">{department.name}</h1>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        {confirming ? (
          <>
            <span className="text-sm text-slate-600">Its courses become institution-wide.</span>
            <button type="button" onClick={remove} disabled={busy} className={danger}>
              {busy ? 'Removing…' : 'Confirm remove'}
            </button>
            <button type="button" onClick={() => setConfirming(false)} disabled={busy} className={secondary}>
              Cancel
            </button>
          </>
        ) : (
          <>
            <button type="button" onClick={() => setEditing(true)} className={secondary}>
              Rename
            </button>
            <button type="button" onClick={() => setConfirming(true)} className={secondary}>
              Remove department
            </button>
          </>
        )}
      </div>
      {error ? <p role="alert" className="basis-full text-sm font-medium text-rose-700">{error}</p> : null}
    </div>
  );
}

/* ---------------------------------------------------------------- courses */

function CourseFields({
  name,
  level,
  type,
  duration,
  departmentId,
  departments,
  onName,
  onLevel,
  onType,
  onDuration,
  onDepartment,
  compact,
}: {
  name: string;
  level: CourseLevel | null;
  type: CourseType;
  duration: CourseDuration;
  departmentId: string | null;
  departments: DepartmentRecord[];
  onName: (v: string) => void;
  onLevel: (v: CourseLevel | null) => void;
  onType: (v: CourseType) => void;
  onDuration: (v: CourseDuration) => void;
  onDepartment: (v: string | null) => void;
  compact?: boolean;
}) {
  const id = (key: string) => (compact ? undefined : `course-${key}`);
  const aria = (text: string) => (compact ? `Edit ${text.toLowerCase()}` : text);
  const head = (key: string, text: string) =>
    compact ? null : (
      <label htmlFor={`course-${key}`} className={label}>
        {text}
      </label>
    );
  return (
    <div className={compact ? 'flex min-w-0 flex-1 flex-wrap items-center gap-2' : 'mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1fr_1.4fr]'}>
      <div className="min-w-0 flex-1">
        {head('name', 'Course name')}
        <input
          id={id('name')}
          aria-label={compact ? 'Edit course name' : 'Course name'}
          value={name}
          onChange={(e) => onName(e.target.value)}
          placeholder="B.Sc. Computer Science"
          maxLength={120}
          required
          className={input}
        />
      </div>
      <div className={compact ? 'w-36' : ''}>
        {head('level', 'Level')}
        <select
          id={id('level')}
          aria-label={aria('Level')}
          value={level ?? ''}
          onChange={(e) => onLevel(e.target.value === '' ? null : (e.target.value as CourseLevel))}
          required={!compact}
          className={input}
        >
          {compact ? <option value="">Level not set</option> : <option value="" disabled>Choose…</option>}
          {COURSE_LEVELS.map((value) => (
            <option key={value} value={value}>
              {COURSE_LEVEL_LABELS[value]}
            </option>
          ))}
        </select>
      </div>
      <div className={compact ? 'w-32' : ''}>
        {head('type', 'Type')}
        <select id={id('type')} aria-label={aria('Type')} value={type} onChange={(e) => onType(e.target.value as CourseType)} className={input}>
          {COURSE_TYPE_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
      </div>
      <div className={compact ? 'w-28' : ''}>
        {head('duration', 'Duration')}
        <select
          id={id('duration')}
          aria-label={aria('Duration')}
          value={duration}
          onChange={(e) => onDuration(e.target.value as CourseDuration)}
          className={input}
        >
          {COURSE_DURATION_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>{o.value}</option>
          ))}
        </select>
      </div>
      <div className={compact ? 'w-44' : ''}>
        {head('department', 'Department')}
        <select
          id={id('department')}
          aria-label={aria('Department')}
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

/** Add a course; on a department's page the department starts selected. */
export function AddCourseCard({
  atLimit,
  count,
  departments,
  defaultDepartmentId = null,
  onAdded,
}: {
  atLimit: boolean;
  count: number;
  departments: DepartmentRecord[];
  defaultDepartmentId?: string | null;
  onAdded: () => void;
}) {
  const [name, setName] = useState('');
  const [level, setLevel] = useState<CourseLevel | null>(null);
  const [type, setType] = useState<CourseType>('degree');
  const [duration, setDuration] = useState<CourseDuration>('3 years');
  const [departmentId, setDepartmentId] = useState<string | null>(defaultDepartmentId);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [added, setAdded] = useState<string | null>(null);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    if (!level) return setError('Choose UG, PG or Doctorate.');
    setBusy(true);
    setError(null);
    setAdded(null);
    try {
      await createCourse({ name: name.trim(), level, type, duration, departmentId });
      setAdded(name.trim());
      setName('');
      onAdded();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className={`${card} p-5 sm:p-6`} aria-labelledby="course-add">
      <h2 id="course-add" className="font-heading text-lg font-bold text-slate-900">Add a course</h2>
      {atLimit ? (
        <p className="mt-2 text-sm text-slate-600">You have {count} of {MAX_COURSES} courses — the list is full.</p>
      ) : (
        <>
          <CourseFields
            name={name}
            level={level}
            type={type}
            duration={duration}
            departmentId={departmentId}
            departments={departments}
            onName={setName}
            onLevel={setLevel}
            onType={setType}
            onDuration={setDuration}
            onDepartment={setDepartmentId}
          />
          <div className="mt-3 flex items-center justify-between gap-3">
            {error ? (
              <p role="alert" className="text-sm font-medium text-rose-700">{error}</p>
            ) : added ? (
              <p role="status" className="text-sm font-medium text-emerald-700">Added {added}.</p>
            ) : (
              <span />
            )}
            <button type="submit" disabled={busy} className={`${primary} min-h-[44px] shrink-0 px-5`}>
              {busy ? 'Adding…' : 'Add course'}
            </button>
          </div>
        </>
      )}
    </form>
  );
}

export function CourseRow({
  course,
  departments,
  onChanged,
}: {
  course: CourseRecord;
  departments: DepartmentRecord[];
  onChanged: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [name, setName] = useState(course.name);
  const [level, setLevel] = useState<CourseLevel | null>(course.level ?? null);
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
      await updateCourse(course.id, { name: name.trim(), level, type, duration, departmentId });
      setEditing(false);
      onChanged();
    } catch (err) {
      setError(messageOf(err));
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
      setError(messageOf(err));
      setBusy(false);
    }
  }

  if (editing) {
    return (
      <li className="py-3">
        <CourseFields
          compact
          name={name}
          level={level}
          type={type}
          duration={duration}
          departmentId={departmentId}
          departments={departments}
          onName={setName}
          onLevel={setLevel}
          onType={setType}
          onDuration={setDuration}
          onDepartment={setDepartmentId}
        />
        <div className="mt-2 flex items-center gap-2">
          <button type="button" onClick={save} disabled={busy} className={primary}>
            {busy ? 'Saving…' : 'Save'}
          </button>
          <button type="button" onClick={() => setEditing(false)} disabled={busy} className={secondary}>
            Cancel
          </button>
        </div>
        {error ? <p role="alert" className="mt-2 text-sm font-medium text-rose-700">{error}</p> : null}
      </li>
    );
  }

  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
      <div className="min-w-0">
        <p className="break-words text-sm font-semibold text-slate-900">{course.name}</p>
        <p className="mt-0.5 text-xs text-slate-500">
          {COURSE_TYPE_LABELS[course.type]} · {course.duration}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {confirming ? (
          <>
            <span className="text-sm text-slate-600">Remove this course?</span>
            <button type="button" onClick={remove} disabled={busy} className={danger}>
              {busy ? 'Removing…' : 'Confirm remove'}
            </button>
            <button type="button" onClick={() => setConfirming(false)} disabled={busy} className={secondary}>
              Cancel
            </button>
          </>
        ) : (
          <>
            <button type="button" onClick={() => setEditing(true)} aria-label={`Edit ${course.name}`} className={secondary}>
              Edit
            </button>
            <button type="button" onClick={() => setConfirming(true)} aria-label={`Remove ${course.name}`} className={secondary}>
              Remove
            </button>
          </>
        )}
      </div>
      {error ? <p role="alert" className="basis-full text-sm font-medium text-rose-700">{error}</p> : null}
    </li>
  );
}
