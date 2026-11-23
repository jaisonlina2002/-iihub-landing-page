import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { Prisma } from '../../../libs/database/generated/prisma/client';
import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import {
  ACADEMIC_MESSAGES,
  MAX_COURSES,
  MAX_DEPARTMENTS,
} from './academic.constants';
import type {
  CreateCourseDto,
  CreateDepartmentDto,
  UpdateCourseDto,
  UpdateDepartmentDto,
} from './dto/academic.dto';

const DEPARTMENT_SELECT = { id: true, code: true, name: true } as const;
const COURSE_SELECT = {
  id: true,
  name: true,
  type: true,
  duration: true,
  departmentId: true,
} as const;

const isUniqueViolation = (error: unknown, field: string): boolean =>
  error instanceof Prisma.PrismaClientKnownRequestError &&
  error.code === 'P2002' &&
  JSON.stringify(error.meta ?? {}).includes(field);

/**
 * The academic lists an institution maintains: departments (code + name,
 * unique per institution) and courses/programmes (name, type, duration,
 * optionally linked to a department).
 *
 * Every route resolves the institution from the session, so no request ever
 * names one. Counts are hard-capped (50 departments, 200 courses); a
 * department can be deleted at any time - its courses are unlinked, never
 * deleted with it.
 */
@Injectable()
export class InstitutionAcademicService {
  constructor(private readonly prisma: PrismaService) {}

  async list(institutionId: string) {
    const [departments, courses] = await Promise.all([
      this.prisma.institutionDepartment.findMany({
        where: { institutionId },
        orderBy: [{ code: 'asc' }, { id: 'asc' }],
        select: DEPARTMENT_SELECT,
      }),
      // No total: bounded by the cap, and a count would be a second query.
      this.prisma.institutionCourse.findMany({
        where: { institutionId },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        select: COURSE_SELECT,
      }),
    ]);
    return { departments, courses };
  }

  /* ------------------------------------------------------- departments */

  async createDepartment(institutionId: string, dto: CreateDepartmentDto) {
    const count = await this.prisma.institutionDepartment.count({
      where: { institutionId },
    });
    if (count >= MAX_DEPARTMENTS) {
      throw new BadRequestException(ACADEMIC_MESSAGES.DEPARTMENT_LIMIT);
    }

    try {
      return await this.prisma.institutionDepartment.create({
        data: { institutionId, code: dto.code, name: dto.name },
        select: DEPARTMENT_SELECT,
      });
    } catch (error) {
      if (isUniqueViolation(error, 'code')) {
        throw new ConflictException(ACADEMIC_MESSAGES.DUPLICATE_CODE);
      }
      throw error;
    }
  }

  async updateDepartment(
    institutionId: string,
    id: string,
    dto: UpdateDepartmentDto,
  ) {
    const dept = await this.prisma.institutionDepartment.findFirst({
      where: { id, institutionId },
      select: { id: true },
    });
    if (!dept) throw new NotFoundException(ACADEMIC_MESSAGES.NOT_FOUND);

    const data: { code?: string; name?: string } = {};
    if (dto.code !== undefined) data.code = dto.code;
    if (dto.name !== undefined) data.name = dto.name;

    try {
      return await this.prisma.institutionDepartment.update({
        where: { id },
        data,
        select: DEPARTMENT_SELECT,
      });
    } catch (error) {
      if (isUniqueViolation(error, 'code')) {
        throw new ConflictException(ACADEMIC_MESSAGES.DUPLICATE_CODE);
      }
      throw error;
    }
  }

  async deleteDepartment(institutionId: string, id: string): Promise<void> {
    const dept = await this.prisma.institutionDepartment.findFirst({
      where: { id, institutionId },
      select: { id: true },
    });
    if (!dept) throw new NotFoundException(ACADEMIC_MESSAGES.NOT_FOUND);
    // Courses re-parent to institution-wide via ON DELETE SET NULL.
    await this.prisma.institutionDepartment.delete({ where: { id } });
  }

  /* ------------------------------------------------------------ courses */

  async createCourse(institutionId: string, dto: CreateCourseDto) {
    const count = await this.prisma.institutionCourse.count({
      where: { institutionId },
    });
    if (count >= MAX_COURSES) {
      throw new BadRequestException(ACADEMIC_MESSAGES.COURSE_LIMIT);
    }

    const departmentId = dto.departmentId ?? null;
    if (departmentId) {
      await this.assertDepartmentBelongs(institutionId, departmentId);
    }

    return this.prisma.institutionCourse.create({
      data: {
        institutionId,
        name: dto.name,
        type: dto.type,
        duration: dto.duration,
        departmentId,
      },
      select: COURSE_SELECT,
    });
  }

  async updateCourse(
    institutionId: string,
    id: string,
    dto: UpdateCourseDto,
  ) {
    const course = await this.prisma.institutionCourse.findFirst({
      where: { id, institutionId },
      select: { id: true },
    });
    if (!course) throw new NotFoundException(ACADEMIC_MESSAGES.NOT_FOUND);

    if (dto.departmentId !== undefined && dto.departmentId !== null) {
      await this.assertDepartmentBelongs(institutionId, dto.departmentId);
    }

    const data: { name?: string; type?: string; duration?: string; departmentId?: string | null } = {};
    if (dto.name !== undefined) data.name = dto.name;
    if (dto.type !== undefined) data.type = dto.type;
    if (dto.duration !== undefined) data.duration = dto.duration;
    if (dto.departmentId !== undefined) data.departmentId = dto.departmentId;

    return this.prisma.institutionCourse.update({
      where: { id },
      data,
      select: COURSE_SELECT,
    });
  }

  async deleteCourse(institutionId: string, id: string): Promise<void> {
    const course = await this.prisma.institutionCourse.findFirst({
      where: { id, institutionId },
      select: { id: true },
    });
    if (!course) throw new NotFoundException(ACADEMIC_MESSAGES.NOT_FOUND);
    await this.prisma.institutionCourse.delete({ where: { id } });
  }

  /* ------------------------------------------------------------- shared */

  private async assertDepartmentBelongs(
    institutionId: string,
    departmentId: string,
  ): Promise<void> {
    const dept = await this.prisma.institutionDepartment.findFirst({
      where: { id: departmentId, institutionId },
      select: { id: true },
    });
    if (!dept) {
      throw new BadRequestException(ACADEMIC_MESSAGES.DEPARTMENT_NOT_MINE);
    }
  }
}
