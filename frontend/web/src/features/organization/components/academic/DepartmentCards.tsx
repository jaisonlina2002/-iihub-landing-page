import Link from 'next/link';
import {
  COURSE_LEVEL_LABELS,
  COURSE_LEVELS,
  coursesOf,
  GENERAL_DEPARTMENT,
  type AcademicLists,
  type CourseRecord,
} from '@/features/organization/api/academic';

const focus =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600';

const PREVIEW = 3;

/** "3 courses" / "1 course". */
export const courseCount = (n: number) => `${n} course${n === 1 ? '' : 's'}`;

function levelLine(courses: CourseRecord[]): string {
  return COURSE_LEVELS.map((level) => [level, courses.filter((c) => c.level === level).length] as const)
    .filter(([, n]) => n > 0)
    .map(([level, n]) => `${COURSE_LEVEL_LABELS[level]} ${n}`)
    .join(' · ');
}

function Card({ href, code, name, courses }: { href: string; code: string | null; name: string; courses: CourseRecord[] }) {
  const preview = courses.slice(0, PREVIEW).map((c) => c.name);
  const more = courses.length - preview.length;
  const levels = levelLine(courses);
  return (
    <li>
      <Link
        href={href}
        className={`group flex h-full flex-col rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition hover:border-indigo-300 hover:shadow-md active:bg-indigo-50/40 ${focus}`}
      >
        <span className="flex items-start justify-between gap-2">
          <span className="min-w-0">
            {code ? (
              <span className="mb-1 inline-flex rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-bold text-slate-600">{code}</span>
            ) : null}
            <span className="block break-words font-heading text-base font-bold text-slate-900">{name}</span>
          </span>
          <span aria-hidden="true" className="mt-1 text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-indigo-600">
            →
          </span>
        </span>
        <span className="mt-1 text-sm font-semibold text-indigo-700">
          {courseCount(courses.length)}
          {levels ? <span className="font-normal text-slate-500"> · {levels}</span> : null}
        </span>
        <span className="mt-2 text-xs leading-relaxed text-slate-600">
          {courses.length === 0 ? 'No courses yet — open to add one.' : `${preview.join(' · ')}${more > 0 ? ` · +${more} more` : ''}`}
        </span>
      </Link>
    </li>
  );
}

/**
 * Departments as cards: name, course count (with the UG / PG / Doctorate
 * split) and the first few courses; each opens the department's page. Courses
 * with no department get their own "Institution-wide" card.
 */
export default function DepartmentCards({ lists, limit }: { lists: AcademicLists; limit?: number }) {
  const general = coursesOf(lists, GENERAL_DEPARTMENT);
  const departments = limit === undefined ? lists.departments : lists.departments.slice(0, limit);
  return (
    <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" aria-label="Departments">
      {departments.map((d) => (
        <Card key={d.id} href={`/org/departments/${d.id}`} code={d.code} name={d.name} courses={coursesOf(lists, d.id)} />
      ))}
      {general.length > 0 && (limit === undefined || departments.length < limit) ? (
        <Card href={`/org/departments/${GENERAL_DEPARTMENT}`} code={null} name="Institution-wide" courses={general} />
      ) : null}
    </ul>
  );
}
