import CoursesPage from './page';

const redirect = jest.fn();
jest.mock('next/navigation', () => ({ redirect: (to: string) => redirect(to) }));

describe('Courses & programmes (old address)', () => {
  it('sends old links to Departments & courses, where courses now live', () => {
    CoursesPage();
    expect(redirect).toHaveBeenCalledWith('/org/departments');
  });
});
