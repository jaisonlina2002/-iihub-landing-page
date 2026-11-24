import { redirect } from 'next/navigation';

/**
 * Courses now live under their departments (Departments & courses). The old
 * address keeps working for bookmarks and links.
 */
export default function CoursesPage() {
  redirect('/org/departments');
}
