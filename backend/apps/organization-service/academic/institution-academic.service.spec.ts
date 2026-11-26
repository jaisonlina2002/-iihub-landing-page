import { describe, expect, it, jest, beforeEach } from '@jest/globals';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';

import { Prisma } from '../../../libs/database/generated/prisma/client';
import { ACADEMIC_MESSAGES, MAX_COURSES, MAX_DEPARTMENTS } from './academic.constants';
import { InstitutionAcademicService } from './institution-academic.service';

const INST = '39d1d7a0-7f6d-4a5c-b0a0-9d6f1b7f3f11';
const DEPT = '77fe86b8-9a19-4d10-9b2a-3f6a3f6f6f6f';
const OTHER = '11fe86b8-9a19-4d10-9b2a-3f6a3f6f6f6f';
const COURSE = '66fe86b8-9a19-4d10-9b2a-3f6a3f6f6f6f';

const deptRow = { id: DEPT, code: 'CSE', name: 'Computer Science' };
const courseRow = {
  id: COURSE,
  name: 'B.Tech CSE',
  type: 'degree',
  duration: '4 years',
  departmentId: DEPT,
};

type Fn = (...args: any[]) => Promise<any>;

const fn = () => jest.fn<Fn>();

const uniqueViolation = (field: string) =>
  new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
    code: 'P2002',
    clientVersion: 'test',
    meta: { target: [field] },
  });

describe('InstitutionAcademicService', () => {
  const institutionDepartment = {
    findMany: fn(),
    count: fn(),
    findFirst: fn(),
    create: fn(),
    update: fn(),
    delete: fn(),
  };
  const institutionCourse = {
    findMany: fn(),
    count: fn(),
    findFirst: fn(),
    create: fn(),
    update: fn(),
    delete: fn(),
  };
  const institution = { findUnique: fn() };
  const service = new InstitutionAcademicService(
    {
      institutionDepartment,
      institutionCourse,
      institution,
    } as never,
    { logAction: fn() } as never,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    institutionDepartment.findMany.mockResolvedValue([]);
    institutionCourse.findMany.mockResolvedValue([]);
    institutionDepartment.count.mockResolvedValue(0);
    institutionCourse.count.mockResolvedValue(0);
    institutionDepartment.findFirst.mockResolvedValue(null);
    institutionCourse.findFirst.mockResolvedValue(null);
  });

  describe('list', () => {
    it('returns both bounded lists for the institution', async () => {
      institutionDepartment.findMany.mockResolvedValue([deptRow]);
      institutionCourse.findMany.mockResolvedValue([courseRow]);

      const result = await service.list(INST);

      expect(result).toEqual({
        departments: [deptRow],
        courses: [courseRow],
        // Nothing reported yet reads as zeros.
        patents: { filed: 0, published: 0, granted: 0, updatedAt: null },
      });
      expect(institutionDepartment.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { institutionId: INST } }),
      );
      expect(institutionCourse.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { institutionId: INST } }),
      );
    });
  });

  describe('createDepartment', () => {
    it('creates the department for the institution', async () => {
      institutionDepartment.create.mockResolvedValue(deptRow);

      const created = await service.createDepartment(INST, { code: 'CSE', name: 'Computer Science' });

      expect(institutionDepartment.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: { institutionId: INST, code: 'CSE', name: 'Computer Science' } }),
      );
      expect(created).toEqual(deptRow);
    });

    it(`refuses beyond the cap (${MAX_DEPARTMENTS})`, async () => {
      institutionDepartment.count.mockResolvedValue(MAX_DEPARTMENTS);

      await expect(
        service.createDepartment(INST, { code: 'CSE', name: 'Computer Science' }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(institutionDepartment.create).not.toHaveBeenCalled();
    });

    it('answers 409 when the code is taken in this institution', async () => {
      institutionDepartment.create.mockRejectedValue(uniqueViolation('code'));

      await expect(
        service.createDepartment(INST, { code: 'CSE', name: 'Computer Science' }),
      ).rejects.toBeInstanceOf(ConflictException);
    });
  });

  describe('updateDepartment', () => {
    it('answers 404 for another institution\'s department (never 403)', async () => {
      institutionDepartment.findFirst.mockResolvedValue(null);

      await expect(
        service.updateDepartment(INST, DEPT, { name: 'New name' }),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(institutionDepartment.update).not.toHaveBeenCalled();
      expect(institutionDepartment.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: DEPT, institutionId: INST } }),
      );
    });

    it('renames only the provided fields', async () => {
      institutionDepartment.findFirst.mockResolvedValue({ id: DEPT });
      institutionDepartment.update.mockResolvedValue({ ...deptRow, name: 'New name' });

      await service.updateDepartment(INST, DEPT, { name: 'New name' });

      expect(institutionDepartment.update).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: DEPT }, data: { name: 'New name' } }),
      );
    });

    it('answers 409 when the new code is taken', async () => {
      institutionDepartment.findFirst.mockResolvedValue({ id: DEPT });
      institutionDepartment.update.mockRejectedValue(uniqueViolation('code'));

      await expect(
        service.updateDepartment(INST, DEPT, { code: 'ME' }),
      ).rejects.toBeInstanceOf(ConflictException);
    });
  });

  describe('deleteDepartment', () => {
    it('deletes the department; its courses are unlinked by the database', async () => {
      institutionDepartment.findFirst.mockResolvedValue({ id: DEPT });

      await service.deleteDepartment(INST, DEPT);

      expect(institutionDepartment.delete).toHaveBeenCalledWith({ where: { id: DEPT } });
    });

    it('answers 404 for another institution\'s department', async () => {
      institutionDepartment.findFirst.mockResolvedValue(null);

      await expect(service.deleteDepartment(INST, DEPT)).rejects.toBeInstanceOf(NotFoundException);
      expect(institutionDepartment.delete).not.toHaveBeenCalled();
    });
  });

  describe('createCourse', () => {
    it(`refuses beyond the cap (${MAX_COURSES})`, async () => {
      institutionCourse.count.mockResolvedValue(MAX_COURSES);

      await expect(
        service.createCourse(INST, { name: 'B.Tech CSE', type: 'degree', duration: '4 years' }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(institutionCourse.create).not.toHaveBeenCalled();
    });

    it('creates an institution-wide programme when no department is named', async () => {
      institutionCourse.create.mockResolvedValue({ ...courseRow, departmentId: null });

      await service.createCourse(INST, { name: 'B.Tech CSE', type: 'degree', duration: '4 years' });

      expect(institutionCourse.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ departmentId: null }),
        }),
      );
    });

    it('refuses a department that belongs to another institution', async () => {
      institutionDepartment.findFirst.mockResolvedValue(null);

      await expect(
        service.createCourse(INST, {
          name: 'B.Tech CSE',
          type: 'degree',
          duration: '4 years',
          departmentId: OTHER,
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(institutionCourse.create).not.toHaveBeenCalled();
    });

    it('links a department of this institution', async () => {
      institutionDepartment.findFirst.mockResolvedValue({ id: DEPT });
      institutionCourse.create.mockResolvedValue(courseRow);

      await service.createCourse(INST, {
        name: 'B.Tech CSE',
        type: 'degree',
        duration: '4 years',
        departmentId: DEPT,
      });

      expect(institutionDepartment.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: DEPT, institutionId: INST } }),
      );
      expect(institutionCourse.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ departmentId: DEPT }),
        }),
      );
    });
  });

  describe('updateCourse', () => {
    it('answers 404 for another institution\'s course', async () => {
      institutionCourse.findFirst.mockResolvedValue(null);

      await expect(
        service.updateCourse(INST, COURSE, { name: 'New' }),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(institutionCourse.update).not.toHaveBeenCalled();
    });

    it('clears the department link when the client sends null', async () => {
      institutionCourse.findFirst.mockResolvedValue({ id: COURSE });
      institutionCourse.update.mockResolvedValue({ ...courseRow, departmentId: null });

      await service.updateCourse(INST, COURSE, { departmentId: null });

      expect(institutionCourse.update).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: COURSE }, data: { departmentId: null } }),
      );
    });

    it('leaves the link untouched when the client omits it', async () => {
      institutionCourse.findFirst.mockResolvedValue({ id: COURSE });
      institutionCourse.update.mockResolvedValue(courseRow);

      await service.updateCourse(INST, COURSE, { name: 'B.Tech CSE (new)' });

      expect(institutionCourse.update).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: COURSE }, data: { name: 'B.Tech CSE (new)' } }),
      );
    });

    it('refuses re-linking to another institution\'s department', async () => {
      institutionCourse.findFirst.mockResolvedValue({ id: COURSE });
      institutionDepartment.findFirst.mockResolvedValue(null);

      await expect(
        service.updateCourse(INST, COURSE, { departmentId: OTHER }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(institutionCourse.update).not.toHaveBeenCalled();
    });
  });

  describe('deleteCourse', () => {
    it('deletes this institution\'s course and answers 404 for another\'s', async () => {
      institutionCourse.findFirst.mockResolvedValueOnce({ id: COURSE });
      await service.deleteCourse(INST, COURSE);
      expect(institutionCourse.delete).toHaveBeenCalledWith({ where: { id: COURSE } });

      institutionCourse.findFirst.mockResolvedValueOnce(null);
      await expect(service.deleteCourse(INST, COURSE)).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  it('names the expected limit message', () => {
    expect(ACADEMIC_MESSAGES.DEPARTMENT_LIMIT).toContain(String(MAX_DEPARTMENTS));
    expect(ACADEMIC_MESSAGES.COURSE_LIMIT).toContain(String(MAX_COURSES));
  });
});
