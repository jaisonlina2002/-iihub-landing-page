'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import DepartmentCards from '@/features/organization/components/academic/DepartmentCards';
import { PatentStatCards, REPORTED_NOTE } from '@/features/organization/components/academic/PatentStats';
import {
  COURSE_LEVEL_LABELS,
  COURSE_LEVEL_NAMES,
  COURSE_LEVELS,
  groupByLevel,
  listAcademic,
  NO_PATENTS,
  type AcademicLists,
  type CourseLevel,
} from '@/features/organization/api/academic';
import { displayMessage } from '@shared/api/user-message';
import { listPublished, PROJECT_POST_TYPES, type PublishedPostRecord } from '@/features/post/api';
import { postTypeLabel } from '@/features/post/types';

const card = 'rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]';
const focus =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600';
const sectionTitle = 'font-heading text-lg font-bold text-slate-900';
const link = `text-sm font-semibold text-indigo-700 hover:text-indigo-900 ${focus}`;

/** How many department cards and projects the dashboard shows before "View all". */
export const DASHBOARD_DEPARTMENTS = 6;
export const DASHBOARD_PROJECTS = 5;

type Load<T> = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; data: T };

/** "Institution-only" / "Public", for a project row. */
export function VisibilityBadge({ audience }: { audience?: string }) {
  const restricted = audience === 'institution';
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${
        restricted ? 'bg-violet-50 text-violet-800 ring-violet-200' : 'bg-slate-50 text-slate-600 ring-slate-200'
      }`}
    >
      {restricted ? 'Institution-only' : 'Public'}
    </span>
  );
}

function CoursesOffered({ lists }: { lists: AcademicLists }) {
  const groups = groupByLevel(lists.courses);
  const [tab, setTab] = useState<CourseLevel>('ug');
  const departmentName = new Map(lists.departments.map((d) => [d.id, d.name]));
  const active = groups.find((g) => g.level === tab)?.courses ?? [];
  const unset = groups.find((g) => g.level === null)?.courses.length ?? 0;

  return (
    <section className={`${card} p-5 sm:p-6`} aria-labelledby="dash-courses">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="dash-courses" className={sectionTitle}>
          Courses offered
        </h2>
        <Link href="/org/departments" className={link}>
          Manage departments &amp; courses
        </Link>
      </div>

      {lists.courses.length === 0 ? (
        <p className="mt-2 text-sm text-slate-600">
          No courses yet.{' '}
          <Link href="/org/departments" className={link}>
            Add your departments and courses
          </Link>{' '}
          to show them here.
        </p>
      ) : (
        <>
          <div role="tablist" aria-label="Course level" className="mt-3 flex flex-wrap gap-2">
            {COURSE_LEVELS.map((level) => {
              const count = groups.find((g) => g.level === level)?.courses.length ?? 0;
              const selected = tab === level;
              return (
                <button
                  key={level}
                  type="button"
                  role="tab"
                  id={`courses-tab-${level}`}
                  aria-selected={selected}
                  aria-controls="courses-panel"
                  onClick={() => setTab(level)}
                  className={`min-h-[36px] rounded-full border px-3 text-sm font-semibold ${focus} ${
                    selected ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {COURSE_LEVEL_LABELS[level]} <span className={selected ? 'text-slate-300' : 'text-slate-400'}>{count}</span>
                </button>
              );
            })}
          </div>
          <div id="courses-panel" role="tabpanel" aria-labelledby={`courses-tab-${tab}`} className="mt-3">
            {active.length === 0 ? (
              <p className="text-sm text-slate-500">No {COURSE_LEVEL_NAMES[tab].toLowerCase()} courses yet.</p>
            ) : (
              <ul className="grid gap-x-6 gap-y-1.5 sm:grid-cols-2">
                {active.map((course) => (
                  <li key={course.id} className="min-w-0 text-sm">
                    <span className="font-semibold text-slate-900">{course.name}</span>
                    <span className="block truncate text-xs text-slate-500">
                      {course.departmentId ? departmentName.get(course.departmentId) ?? 'Institution-wide' : 'Institution-wide'}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          {unset > 0 ? (
            <p className="mt-3 text-xs text-slate-500">
              {unset} course{unset === 1 ? ' has' : 's have'} no level yet — open its department to set UG, PG or Doctorate.
            </p>
          ) : null}
        </>
      )}

      {lists.departments.length > 0 ? (
        <div className="mt-5">
          <div className="mb-2 flex items-baseline justify-between gap-2">
            <h3 className="text-sm font-bold uppercase tracking-wide text-slate-600">Departments</h3>
            {lists.departments.length > DASHBOARD_DEPARTMENTS ? (
              <Link href="/org/departments" className={link}>
                View all {lists.departments.length}
              </Link>
            ) : null}
          </div>
          <DepartmentCards lists={lists} limit={DASHBOARD_DEPARTMENTS} />
        </div>
      ) : null}
    </section>
  );
}

function Projects({ state }: { state: Load<PublishedPostRecord[]> }) {
  return (
    <section className={`${card} p-5 sm:p-6`} aria-labelledby="dash-projects">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="dash-projects" className={sectionTitle}>
          Projects
        </h2>
        <div className="flex flex-wrap items-center gap-3">
          <Link href="/org/posts" className={link}>
            Manage
          </Link>
          <Link
            href="/create"
            className={`inline-flex min-h-[36px] items-center rounded-xl bg-indigo-600 px-3 text-sm font-semibold text-white hover:bg-indigo-700 ${focus}`}
          >
            Create project
          </Link>
        </div>
      </div>
      <p className="mt-1 text-xs text-slate-500">
        Projects can be public, or Institution-only: then only your institution&apos;s members and confirmed students can open them.
      </p>
      {state.status === 'loading' ? (
        <p role="status" className="mt-3 text-sm text-slate-500">Loading projects…</p>
      ) : state.status === 'error' ? (
        <p role="alert" className="mt-3 text-sm text-rose-700">{state.message}</p>
      ) : state.data.length === 0 ? (
        <p className="mt-3 text-sm text-slate-600">No projects yet. Publish a UG or PG project, a thesis or a research paper to list it here.</p>
      ) : (
        <ul className="mt-3 divide-y divide-slate-100">
          {state.data.map((post) => (
            <li key={post.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
              <span className="min-w-0">
                <Link href={`/post/${post.id}`} className={`block truncate text-sm font-semibold text-slate-900 hover:text-indigo-700 ${focus}`}>
                  {post.title?.trim() || 'Untitled project'}
                </Link>
                <span className="text-xs text-slate-500">{postTypeLabel(post.postType)}</span>
              </span>
              <span className="flex items-center gap-2">
                <VisibilityBadge audience={post.audience} />
                <Link href={`/create?draft=${post.id}`} className={link} aria-label={`Edit ${post.title?.trim() || 'project'}`}>
                  Edit
                </Link>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/**
 * The institution dashboard's own sections: Courses offered (UG / PG /
 * Doctorate, with department cards), Patent statistics (as the institution
 * reports them) and Projects (public or institution-only). One academic read
 * and one bounded posts read.
 */
export default function InstitutionSections() {
  const [academic, setAcademic] = useState<Load<AcademicLists>>({ status: 'loading' });
  const [projects, setProjects] = useState<Load<PublishedPostRecord[]>>({ status: 'loading' });

  useEffect(() => {
    let cancelled = false;
    listAcademic()
      .then((data) => !cancelled && setAcademic({ status: 'ready', data }))
      .catch((err: unknown) => {
        if (!cancelled) {
          setAcademic({ status: 'error', message: displayMessage(err, 'Could not load the academic details.') });
        }
      });
    listPublished(DASHBOARD_PROJECTS, 0, PROJECT_POST_TYPES)
      .then((page) => !cancelled && setProjects({ status: 'ready', data: page.posts }))
      .catch(() => {
        if (!cancelled) setProjects({ status: 'error', message: 'Could not load your projects.' });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <>
      {academic.status === 'ready' ? (
        <CoursesOffered lists={academic.data} />
      ) : (
        <section className={`${card} p-5 sm:p-6`} aria-labelledby="dash-courses">
          <h2 id="dash-courses" className={sectionTitle}>
            Courses offered
          </h2>
          {academic.status === 'loading' ? (
            <p role="status" className="mt-2 text-sm text-slate-500">Loading courses…</p>
          ) : (
            <p role="alert" className="mt-2 text-sm text-rose-700">{academic.message}</p>
          )}
        </section>
      )}

      <section className={`${card} p-5 sm:p-6`} aria-labelledby="dash-patents">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="dash-patents" className={sectionTitle}>
            Patent statistics
          </h2>
          <Link href="/org/profile#patents-heading" className={link}>
            Update
          </Link>
        </div>
        <p className="mt-1 text-xs text-slate-500">{REPORTED_NOTE}</p>
        <div className="mt-3">
          {academic.status === 'ready' ? (
            <PatentStatCards patents={academic.data.patents ?? NO_PATENTS} />
          ) : academic.status === 'loading' ? (
            <p role="status" className="text-sm text-slate-500">Loading…</p>
          ) : (
            <p className="text-sm text-slate-500">Not loaded.</p>
          )}
        </div>
      </section>

      <Projects state={projects} />
    </>
  );
}
