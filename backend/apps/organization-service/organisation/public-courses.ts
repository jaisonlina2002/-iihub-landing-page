import { PrismaService } from '../../../libs/database/postgres/prisma.service';

/** One public row of an institution's programmes list. */
export interface PublicCourseView {
  name: string;
  type: string;
  duration: string;
  /** The department's name, or null for an institution-wide programme. */
  department: string | null;
}

/** As many public course rows as the course cap allows. */
export const PUBLIC_COURSES_MAX = 200;

/**
 * The programmes an institution lists publicly, sorted for display:
 * department name ascending (institution-wide last), then programme name.
 * Bounded by PUBLIC_COURSES_MAX, so the sort runs on at most 200 rows and
 * can be exact.
 */
export async function fetchPublicCourses(
  prisma: PrismaService,
  institutionId: string,
): Promise<PublicCourseView[]> {
  const rows = await prisma.institutionCourse.findMany({
    where: { institutionId },
    take: PUBLIC_COURSES_MAX,
    select: {
      name: true,
      type: true,
      duration: true,
      department: { select: { name: true } },
    },
  });
  rows.sort((a, b) => {
    const da = a.department?.name ?? '￿';
    const db = b.department?.name ?? '￿';
    const byDepartment = da.localeCompare(db);
    return byDepartment !== 0 ? byDepartment : a.name.localeCompare(b.name);
  });
  return rows.map((row) => ({
    name: row.name,
    type: row.type,
    duration: row.duration,
    department: row.department?.name ?? null,
  }));
}
