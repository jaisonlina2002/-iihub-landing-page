'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import OrgShell from '@/features/organization/components/OrgShell';
import {
  AddCourseCard,
  card,
  CourseRow,
  DepartmentHeader,
  focus,
  MAX_COURSES,
  useAcademicLists,
} from '@/features/organization/components/academic/AcademicEditors';
import { courseCount } from '@/features/organization/components/academic/DepartmentCards';
import { COURSE_LEVEL_LABELS, COURSE_LEVEL_NAMES, coursesOf, GENERAL_DEPARTMENT, groupByLevel } from '@/features/organization/api/academic';

const back = `inline-flex min-h-[40px] items-center gap-1 rounded-lg text-sm font-semibold text-indigo-700 hover:text-indigo-900 ${focus}`;

/**
 * One department: its courses grouped UG / PG / Doctorate (and "Level not
 * set" for older courses), with add / edit / remove, and the department's own
 * rename and remove. `/org/departments/general` is the institution-wide group
 * (courses with no department). Only this institution's rows ever load: the
 * API resolves the institution from the session.
 */
export default function DepartmentPage() {
  const params = useParams<{ id: string }>();
  const id = typeof params?.id === 'string' ? params.id : '';
  const router = useRouter();
  const { session, lists, error, refresh } = useAcademicLists();

  if (session.status === 'loading' || (!lists && !error && session.kind !== 'organization')) {
    return <OrgShell><p role="status" className="text-center text-sm text-slate-500">Loading department…</p></OrgShell>;
  }
  if (session.kind === 'organization') {
    return (
      <OrgShell>
        <section className={`${card} space-y-3 p-6 text-center`}>
          <h1 className="font-heading text-xl font-bold text-slate-900">Institutions only</h1>
          <Link href="/org/dashboard" className={back}>Dashboard</Link>
        </section>
      </OrgShell>
    );
  }
  if (error || !lists) {
    return (
      <OrgShell>
        <section className={`${card} space-y-4 p-6 text-center`}>
          <p role="alert" className="text-sm font-medium text-rose-700">{error}</p>
          <button type="button" onClick={refresh} className="rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700">
            Try again
          </button>
        </section>
      </OrgShell>
    );
  }

  const general = id === GENERAL_DEPARTMENT;
  const department = general ? null : lists.departments.find((d) => d.id === id) ?? null;
  const backLink = (
    <Link href="/org/departments" className={back}>
      <span aria-hidden="true">←</span> All departments
    </Link>
  );

  if (!general && !department) {
    return (
      <OrgShell>
        {backLink}
        <section className={`${card} space-y-2 p-6 text-center`}>
          <h1 className="font-heading text-xl font-bold text-slate-900">Department not found</h1>
          <p className="text-sm text-slate-600">It may have been removed. Its courses, if any, are now institution-wide.</p>
        </section>
      </OrgShell>
    );
  }

  const courses = coursesOf(lists, id);
  const groups = groupByLevel(courses).filter((g) => g.level !== null || g.courses.length > 0);

  return (
    <OrgShell>
      {backLink}
      <header className={`${card} p-5 sm:p-6`}>
        {department ? (
          <DepartmentHeader department={department} onChanged={refresh} onRemoved={() => router.push('/org/departments')} />
        ) : (
          <h1 className="font-heading text-2xl font-extrabold tracking-tight text-slate-900">Institution-wide</h1>
        )}
        <p className="mt-2 text-sm text-slate-600">
          {courseCount(courses.length)}
          {general ? ' that belong to no single department.' : '.'}
        </p>
      </header>

      <section className={`${card} p-5 sm:p-6`} aria-labelledby="dept-courses">
        <h2 id="dept-courses" className="font-heading text-lg font-bold text-slate-900">Courses</h2>
        {courses.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">No courses in this department yet. Add the first one below.</p>
        ) : (
          <div className="mt-3 space-y-5">
            {groups.map((group) => (
              <section key={group.level ?? 'unset'} aria-label={group.level ? COURSE_LEVEL_NAMES[group.level] : 'Level not set'}>
                <h3 className="flex items-baseline gap-2 text-sm font-bold uppercase tracking-wide text-slate-600">
                  {group.level ? COURSE_LEVEL_LABELS[group.level] : 'Level not set'}
                  <span className="text-xs font-semibold normal-case text-slate-400">{courseCount(group.courses.length)}</span>
                </h3>
                {group.courses.length === 0 ? (
                  <p className="mt-1 text-sm text-slate-400">None yet.</p>
                ) : (
                  <ul className="divide-y divide-slate-100">
                    {group.courses.map((course) => (
                      <CourseRow key={course.id} course={course} departments={lists.departments} onChanged={refresh} />
                    ))}
                  </ul>
                )}
              </section>
            ))}
          </div>
        )}
      </section>

      <AddCourseCard
        key={id}
        atLimit={lists.courses.length >= MAX_COURSES}
        count={lists.courses.length}
        departments={lists.departments}
        defaultDepartmentId={department?.id ?? null}
        onAdded={refresh}
      />
    </OrgShell>
  );
}
