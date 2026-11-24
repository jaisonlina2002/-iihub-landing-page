'use client';

import Link from 'next/link';
import OrgShell from '@/features/organization/components/OrgShell';
import { AddDepartmentCard, card, MAX_DEPARTMENTS, useAcademicLists } from '@/features/organization/components/academic/AcademicEditors';
import DepartmentCards from '@/features/organization/components/academic/DepartmentCards';

/**
 * Departments & courses for an institution admin: departments are the cards,
 * each with its course count and a preview; a card opens the department's own
 * page, where its courses (grouped UG / PG / Doctorate) are added and edited.
 * Courses with no department sit under "Institution-wide".
 *
 * Institutions only — the API answers 403 for organisations, and this screen
 * shows a locked card instead of a form.
 */
export default function DepartmentsPage() {
  const { session, lists, error, refresh } = useAcademicLists();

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

  if (error) {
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

  if (!lists) {
    return <OrgShell><p role="status" className="text-center text-sm text-slate-500">Loading departments…</p></OrgShell>;
  }

  const empty = lists.departments.length === 0 && lists.courses.length === 0;

  return (
    <OrgShell>
      <header className={`${card} p-5 sm:p-6`}>
        <h1 className="font-heading text-2xl font-extrabold tracking-tight text-slate-900">Departments &amp; courses</h1>
        <p className="mt-1 text-sm text-slate-600">
          Open a department to see and manage its courses, grouped UG, PG and Doctorate. Removing a department leaves its
          courses untouched — they become institution-wide.
        </p>
      </header>

      <AddDepartmentCard atLimit={lists.departments.length >= MAX_DEPARTMENTS} count={lists.departments.length} onAdded={refresh} />

      <section className={`${card} p-5 sm:p-6`} aria-labelledby="dept-list">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="dept-list" className="font-heading text-lg font-bold text-slate-900">Departments</h2>
          <p className="text-sm text-slate-500">
            {lists.departments.length} of {MAX_DEPARTMENTS}
          </p>
        </div>
        {empty ? (
          <p className="mt-3 text-sm text-slate-500">No departments yet. Add the first one above, then open it to add its courses.</p>
        ) : (
          <div className="mt-3">
            <DepartmentCards lists={lists} />
          </div>
        )}
      </section>
    </OrgShell>
  );
}
