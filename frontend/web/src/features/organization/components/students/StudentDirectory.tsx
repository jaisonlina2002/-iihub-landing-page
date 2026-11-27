'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import Avatar from '@/shared/ui/Avatar';
import { SkeletonAvatar, SkeletonLine, SkeletonRegion } from '@/shared/ui/Skeleton';
import { listAcademic, type AcademicLists } from '@/features/organization/api/academic';
import {
  DIRECTORY_YEAR_LABELS,
  DIRECTORY_YEARS,
  associationError,
  fetchStudentDirectory,
  relationshipLabel,
  studyYearLabel,
  updateStudentDetails,
  type DirectoryYear,
  type StudentCard,
} from '@/features/organization/api/associations';
import { errorStatus } from '@/shared/api-client/client';
import VerifiedTick from '@/shared/ui/VerifiedTick';

const focus =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600';
const field = `min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-800 ${focus}`;
const smallButton = `inline-flex min-h-[40px] items-center justify-center rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60 ${focus}`;
const primaryButton = `inline-flex min-h-[40px] items-center justify-center rounded-lg bg-indigo-600 px-3 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60 ${focus}`;

/** How long the search box waits after the last key before asking the server. */
export const SEARCH_DEBOUNCE_MS = 350;

type Filters = { department: string; year: DirectoryYear | ''; q: string };
const NO_FILTERS: Filters = { department: '', year: '', q: '' };

type Load =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; students: StudentCard[]; nextCursor: string | null; more: boolean };

function loadMessage(e: unknown): string {
  const status = errorStatus(e);
  return status === 401 || status === 403
    ? 'Please sign in to your institution account.'
    : 'The student directory could not be loaded. Please try again.';
}

/**
 * The Student Directory: confirmed students, scholars and alumni (faculty are
 * not students and are left out). Department, academic year and search are
 * filtered on the server and combine. Each card shows only the photo, name,
 * department, course and year, and links to the person's own profile page,
 * which applies their privacy settings.
 */
export default function StudentDirectory({ onNotice }: { onNotice: (message: string | null) => void }) {
  const [academic, setAcademic] = useState<AcademicLists | null>(null);
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [search, setSearch] = useState('');
  const [state, setState] = useState<Load>({ status: 'loading' });
  const [editing, setEditing] = useState<string | null>(null);
  const request = useRef(0);

  useEffect(() => {
    let cancelled = false;
    listAcademic()
      .then((lists) => !cancelled && setAcademic(lists))
      // Without the lists the directory still works; only the department filter is empty.
      .catch(() => !cancelled && setAcademic({ departments: [], courses: [] }));
    return () => {
      cancelled = true;
    };
  }, []);

  // The search box asks the server once typing pauses.
  useEffect(() => {
    const timer = setTimeout(() => setFilters((f) => (f.q === search.trim() ? f : { ...f, q: search.trim() })), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [search]);

  const load = useCallback(
    (cursor: string | null) => {
      const id = ++request.current;
      setState((current) =>
        cursor && current.status === 'ready' ? { ...current, more: true } : { status: 'loading' },
      );
      fetchStudentDirectory(
        { department: filters.department || null, year: filters.year || null, q: filters.q || null },
        cursor,
      )
        .then((page) => {
          if (id !== request.current) return; // an older answer, overtaken by a newer filter
          setState((current) => ({
            status: 'ready',
            students: cursor && current.status === 'ready' ? [...current.students, ...page.students] : page.students,
            nextCursor: page.nextCursor,
            more: false,
          }));
        })
        .catch((e: unknown) => {
          if (id === request.current) setState({ status: 'error', message: loadMessage(e) });
        });
    },
    [filters],
  );

  useEffect(() => load(null), [load]);

  const filtered = filters.department !== '' || filters.year !== '' || filters.q !== '';
  const reset = () => {
    setSearch('');
    setFilters(NO_FILTERS);
  };

  const replace = (id: string, patch: Partial<StudentCard>) =>
    setState((current) =>
      current.status === 'ready'
        ? { ...current, students: current.students.map((s) => (s.id === id ? { ...s, ...patch } : s)) }
        : current,
    );

  return (
    <div>
      <div className="mb-3">
        <h2 className="font-heading text-lg font-bold text-slate-900">Student Directory</h2>
        <p className="mt-0.5 text-sm text-slate-600">
          Students, scholars and alumni who confirmed their link with your institution. Faculty are listed under All
          confirmed.
        </p>
      </div>

      <form
        role="search"
        aria-label="Filter students"
        className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_1fr_1.4fr_auto] sm:items-end"
        onSubmit={(e) => {
          e.preventDefault();
          setFilters((f) => ({ ...f, q: search.trim() }));
        }}
      >
        <label className="text-xs font-semibold text-slate-600">
          Department
          <select
            value={filters.department}
            onChange={(e) => setFilters((f) => ({ ...f, department: e.target.value }))}
            className={`mt-1 ${field}`}
          >
            <option value="">All departments</option>
            {(academic?.departments ?? []).map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs font-semibold text-slate-600">
          Academic year
          <select
            value={filters.year}
            onChange={(e) => setFilters((f) => ({ ...f, year: e.target.value as DirectoryYear | '' }))}
            className={`mt-1 ${field}`}
          >
            <option value="">All years</option>
            {DIRECTORY_YEARS.map((y) => (
              <option key={y} value={y}>
                {DIRECTORY_YEAR_LABELS[y]}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs font-semibold text-slate-600">
          Search
          <input
            type="search"
            value={search}
            maxLength={80}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Name, department or course"
            className={`mt-1 ${field}`}
          />
        </label>
        <button type="button" onClick={reset} disabled={!filtered && search === ''} className={smallButton}>
          Reset filters
        </button>
      </form>

      <div className="mt-4">
        {state.status === 'loading' ? (
          <SkeletonRegion label="Loading students…">
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {[0, 1, 2].map((i) => (
                <li key={i} className="flex items-center gap-3 rounded-2xl border border-slate-200 p-4">
                  <SkeletonAvatar size={48} />
                  <div className="flex-1 space-y-2">
                    <SkeletonLine className="h-3 w-2/3" />
                    <SkeletonLine className="h-3 w-1/2" soft />
                  </div>
                </li>
              ))}
            </ul>
          </SkeletonRegion>
        ) : state.status === 'error' ? (
          <div className="space-y-3">
            <p role="alert" className="text-sm text-rose-700">
              {state.message}
            </p>
            {state.message.startsWith('Please sign in') ? (
              <Link href="/org/login" className={primaryButton}>
                Institution sign in
              </Link>
            ) : (
              <button type="button" onClick={() => load(null)} className={smallButton}>
                Try again
              </button>
            )}
          </div>
        ) : state.students.length === 0 ? (
          filtered ? (
            <div className="rounded-2xl border border-dashed border-slate-300 p-6 text-center">
              <p className="text-sm text-slate-700">No students match the selected filters.</p>
              <button type="button" onClick={reset} className={`mt-3 ${smallButton}`}>
                Reset filters
              </button>
            </div>
          ) : (
            <p className="rounded-2xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-700">
              No students are currently associated with your institution.
            </p>
          )
        ) : (
          <>
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-label="Students">
              {state.students.map((student) => (
                <li key={student.id} className="flex flex-col rounded-2xl border border-slate-200 bg-white p-4">
                  <StudentCardBody student={student} />
                  {editing === student.id && academic ? (
                    <DetailsForm
                      student={student}
                      academic={academic}
                      onCancel={() => setEditing(null)}
                      onSaved={(patch) => {
                        replace(student.id, patch);
                        setEditing(null);
                        onNotice(`Details saved for ${student.person.fullName}.`);
                      }}
                    />
                  ) : (
                    <div className="mt-3 flex flex-wrap gap-2">
                      {student.person.username ? (
                        <Link
                          href={`/profile/${encodeURIComponent(student.person.username)}`}
                          className={primaryButton}
                          aria-label={`View profile of ${student.person.fullName}`}
                        >
                          View profile
                        </Link>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => {
                          onNotice(null);
                          setEditing(student.id);
                        }}
                        disabled={!academic}
                        className={smallButton}
                        aria-label={`Edit details for ${student.person.fullName}`}
                      >
                        Edit details
                      </button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
            {state.nextCursor ? (
              <button type="button" onClick={() => load(state.nextCursor)} disabled={state.more} className={`mt-4 ${smallButton}`}>
                {state.more ? 'Loading…' : 'Show more'}
              </button>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}

function StudentCardBody({ student }: { student: StudentCard }) {
  const year = studyYearLabel(student.yearOfStudy, student.relationshipType);
  const type = student.relationshipType === 'current_student' || student.relationshipType === 'alumni'
    ? null
    : relationshipLabel(student.relationshipType);
  return (
    <div className="flex min-w-0 items-start gap-3">
      <Avatar src={student.person.avatarUrl ?? undefined} name={student.person.fullName} size={48} />
      <div className="min-w-0">
        <p className="flex min-w-0 items-center gap-1">
          <span className="truncate text-sm font-bold text-slate-900">{student.person.fullName}</span>
          {student.person.verified ? <VerifiedTick /> : null}
        </p>
        <dl className="mt-1 space-y-0.5 text-xs text-slate-600">
          <div className="flex gap-1">
            <dt className="sr-only">Department</dt>
            <dd className="truncate">{student.department?.name ?? 'Department not set'}</dd>
          </div>
          <div className="flex gap-1">
            <dt className="sr-only">Course</dt>
            <dd className="truncate">{student.course?.name ?? 'Course not set'}</dd>
          </div>
          <div className="flex flex-wrap gap-1">
            <dt className="sr-only">Year</dt>
            <dd>
              <span className="inline-flex rounded-full bg-indigo-50 px-2 py-0.5 font-semibold text-indigo-800 ring-1 ring-inset ring-indigo-200">
                {year ?? 'Year not set'}
              </span>
              {type ? <span className="ml-1 text-slate-500">· {type}</span> : null}
            </dd>
          </div>
        </dl>
      </div>
    </div>
  );
}

function DetailsForm({
  student,
  academic,
  onCancel,
  onSaved,
}: {
  student: StudentCard;
  academic: AcademicLists;
  onCancel: () => void;
  onSaved: (patch: Pick<StudentCard, 'department' | 'course' | 'admissionYear' | 'yearOfStudy'>) => void;
}) {
  const [departmentId, setDepartmentId] = useState(student.department?.id ?? '');
  const [courseId, setCourseId] = useState(student.course?.id ?? '');
  const [year, setYear] = useState(student.admissionYear ? String(student.admissionYear) : '');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const thisYear = new Date().getFullYear();

  // Courses of the chosen department, plus institution-wide ones.
  const courses = useMemo(
    () => academic.courses.filter((c) => !departmentId || !c.departmentId || c.departmentId === departmentId),
    [academic.courses, departmentId],
  );

  const save = async () => {
    setError(null);
    const trimmed = year.trim();
    const admissionYear = trimmed === '' ? null : Number(trimmed);
    if (admissionYear !== null && (!/^\d{4}$/.test(trimmed) || admissionYear < 1950 || admissionYear > thisYear + 1)) {
      setError(`Enter a four-digit year from 1950 to ${thisYear + 1}, or leave it empty.`);
      return;
    }
    setSaving(true);
    try {
      onSaved(
        await updateStudentDetails(student.id, {
          departmentId: departmentId || null,
          courseId: courseId || null,
          admissionYear,
        }),
      );
    } catch (e) {
      setError(associationError(e, 'The details could not be saved. Please try again.'));
    } finally {
      setSaving(false);
    }
  };

  const idBase = `details-${student.id}`;
  return (
    <fieldset className="mt-3 space-y-2 border-t border-slate-100 pt-3" aria-label={`Details for ${student.person.fullName}`}>
      <label className="block text-xs font-semibold text-slate-600" htmlFor={`${idBase}-dept`}>
        Department
      </label>
      <select
        id={`${idBase}-dept`}
        value={departmentId}
        onChange={(e) => {
          setDepartmentId(e.target.value);
          const course = academic.courses.find((c) => c.id === courseId);
          if (course?.departmentId && course.departmentId !== e.target.value) setCourseId('');
        }}
        className={field}
      >
        <option value="">Not set</option>
        {academic.departments.map((d) => (
          <option key={d.id} value={d.id}>
            {d.name}
          </option>
        ))}
      </select>
      <label className="block text-xs font-semibold text-slate-600" htmlFor={`${idBase}-course`}>
        Course
      </label>
      <select
        id={`${idBase}-course`}
        value={courseId}
        onChange={(e) => {
          setCourseId(e.target.value);
          const course = academic.courses.find((c) => c.id === e.target.value);
          if (course?.departmentId) setDepartmentId(course.departmentId);
        }}
        className={field}
      >
        <option value="">Not set</option>
        {courses.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
      <label className="block text-xs font-semibold text-slate-600" htmlFor={`${idBase}-year`}>
        Admission year
      </label>
      <input
        id={`${idBase}-year`}
        inputMode="numeric"
        value={year}
        onChange={(e) => setYear(e.target.value)}
        placeholder={`e.g. ${thisYear}`}
        aria-invalid={error ? true : undefined}
        aria-describedby={`${idBase}-help`}
        className={field}
      />
      <p id={`${idBase}-help`} className="text-[11px] text-slate-500">
        The academic year (1st to 4th) is worked out from this; academic years start in June.
      </p>
      {error ? (
        <p role="alert" className="text-xs text-rose-700">
          {error}
        </p>
      ) : null}
      <div className="flex gap-2 pt-1">
        <button type="button" onClick={save} disabled={saving} className={primaryButton}>
          {saving ? 'Saving…' : 'Save details'}
        </button>
        <button type="button" onClick={onCancel} disabled={saving} className={smallButton}>
          Cancel
        </button>
      </div>
    </fieldset>
  );
}
