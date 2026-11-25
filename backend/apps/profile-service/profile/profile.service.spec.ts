import { HttpException } from '@nestjs/common';
import { afterAll, beforeEach, describe, expect, it, jest } from '@jest/globals';

import { Prisma } from '../../../libs/database/generated/prisma/client';
import type { PrismaService } from '../../../libs/database/postgres/prisma.service';
import { ProfileService } from './profile.service';

/**
 * M2-4-05 unit coverage for the rules that do not need a database: the
 * 30-day username change rule, the taken-username conflict, the availability
 * check ignoring the caller's own username and the end-year guard. The HTTP
 * suite (profile-setup.http.spec.ts) drives the same paths end to end.
 */
describe('ProfileService', () => {
  const USER_ID = 'user-1';
  const NOW = new Date('2026-10-15T12:00:00Z');
  const THIRTY_DAYS_AGO = new Date('2026-09-15T12:00:00Z');
  const YESTERDAY = new Date('2026-10-14T12:00:00Z');

  const userFindUnique = jest.fn<(...args: unknown[]) => Promise<unknown>>();
  const userFindFirst = jest.fn<(...args: unknown[]) => Promise<unknown>>();
  const userUpdate = jest.fn<(...args: unknown[]) => Promise<unknown>>();
  const educationDeleteMany =
    jest.fn<(...args: unknown[]) => Promise<unknown>>();
  const educationCreateMany =
    jest.fn<(...args: unknown[]) => Promise<unknown>>();
  const educationFindMany = jest.fn<(...args: unknown[]) => Promise<unknown>>();
  const educationUpdateMany = jest.fn<(...args: unknown[]) => Promise<unknown>>();
  const employmentDeleteMany =
    jest.fn<(...args: unknown[]) => Promise<unknown>>();
  const employmentCreateMany =
    jest.fn<(...args: unknown[]) => Promise<unknown>>();
  const employmentFindMany = jest.fn<(...args: unknown[]) => Promise<unknown>>();
  const employmentUpdateMany = jest.fn<(...args: unknown[]) => Promise<unknown>>();
  const resumeImportFindFirst = jest.fn<(...args: unknown[]) => Promise<unknown>>();
  const lockUser = jest.fn<(...args: unknown[]) => Promise<unknown>>();

  const prisma = {
    user: {
      findUnique: userFindUnique,
      findFirst: userFindFirst,
      update: userUpdate,
    },
    userEducation: {
      deleteMany: educationDeleteMany,
      createMany: educationCreateMany,
      findMany: educationFindMany,
      updateMany: educationUpdateMany,
    },
    userEmployment: {
      deleteMany: employmentDeleteMany,
      createMany: employmentCreateMany,
      findMany: employmentFindMany,
      updateMany: employmentUpdateMany,
    },
    resumeImport: {
      findFirst: resumeImportFindFirst,
    },
    $transaction: jest.fn<
      (fn: (tx: unknown) => Promise<unknown>) => Promise<unknown>
    >(async (fn) =>
      fn({
        $queryRaw: lockUser,
        user: { update: userUpdate, findUnique: userFindUnique },
        resumeImport: { findFirst: resumeImportFindFirst },
        userEducation: {
          deleteMany: educationDeleteMany,
          createMany: educationCreateMany,
          findMany: educationFindMany,
          updateMany: educationUpdateMany,
        },
        userEmployment: {
          deleteMany: employmentDeleteMany,
          createMany: employmentCreateMany,
          findMany: employmentFindMany,
          updateMany: employmentUpdateMany,
        },
      }),
    ),
  };

  let service: ProfileService;

  /** A full setup row; override only the fields a test cares about. */
  const freshUser = (overrides: Record<string, unknown> = {}) => ({
    username: 'asha.k',
    usernameChangedAt: null,
    location: null,
    bio: null,
    accountRole: [] as string[],
    skills: [] as string[],
    languages: [] as unknown[],
    socialLinks: null,
    portfolioUrl: null,
    visibility: 'public',
    visibilityAudience: [] as string[],
    visibilityPeople: [] as string[],
    hideContactInfo: true,
    educations: [] as unknown[],
    employment: [] as unknown[],
    ...overrides,
  });

  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Date, 'now').mockReturnValue(NOW.getTime());
    // No page links in these tests: nothing is blocked, the rebuild is a no-op.
    const affiliations = {
      checkLinks: jest.fn(async () => ({ blocked: new Set<string>() })),
      syncUser: jest.fn(async () => undefined),
    };
    service = new ProfileService(prisma as unknown as PrismaService, affiliations as never);

    // Default: a fresh active account with no setup yet.
    userFindUnique.mockResolvedValue(freshUser());
    userFindFirst.mockResolvedValue(null);
    userUpdate.mockResolvedValue({ id: USER_ID });
    educationDeleteMany.mockResolvedValue({ count: 0 });
    educationCreateMany.mockResolvedValue({ count: 0 });
    employmentDeleteMany.mockResolvedValue({ count: 0 });
    employmentCreateMany.mockResolvedValue({ count: 0 });
    educationFindMany.mockResolvedValue([]);
    employmentFindMany.mockResolvedValue([]);
    resumeImportFindFirst.mockResolvedValue(null);
    educationUpdateMany.mockResolvedValue({ count: 1 });
    employmentUpdateMany.mockResolvedValue({ count: 1 });
    lockUser.mockResolvedValue([]);
  });

  afterAll(() => {
    jest.restoreAllMocks();
  });

  describe('saveStep1 username rules', () => {
    it('keeps the username when it is unchanged and does not touch usernameChangedAt', async () => {
      await service.saveStep1(USER_ID, { username: 'asha.k' });

      expect(userUpdate).not.toHaveBeenCalled();
    });

    it('sets the username and its changed-at stamp on the first change', async () => {
      await service.saveStep1(USER_ID, { username: 'new.handle' });

      expect(userUpdate).toHaveBeenCalledWith({
        where: { id: USER_ID },
        data: { username: 'new.handle', usernameChangedAt: expect.any(Date) },
      });
    });

    it('refuses a second change within the 30-day cooldown (429)', async () => {
      userFindUnique.mockResolvedValue(
        freshUser({ usernameChangedAt: YESTERDAY }),
      );

      await expect(
        service.saveStep1(USER_ID, { username: 'new.handle' }),
      ).rejects.toMatchObject({ status: 429 });
      expect(userUpdate).not.toHaveBeenCalled();
    });

    it('allows a change again once 30 days have passed', async () => {
      userFindUnique.mockResolvedValue(
        freshUser({ usernameChangedAt: THIRTY_DAYS_AGO }),
      );

      await service.saveStep1(USER_ID, { username: 'new.handle' });

      expect(userUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ username: 'new.handle' }),
        }),
      );
    });

    it('answers 409 when another account already owns the username', async () => {
      userFindFirst.mockResolvedValue({ id: 'someone-else' });

      await expect(
        service.saveStep1(USER_ID, { username: 'taken.handle' }),
      ).rejects.toMatchObject({ status: 409 });
      expect(userUpdate).not.toHaveBeenCalled();
    });

    it('never lets the cooldown block re-saving the current username', async () => {
      userFindUnique.mockResolvedValue(
        freshUser({ usernameChangedAt: YESTERDAY }),
      );

      await service.saveStep1(USER_ID, {
        username: 'asha.k',
        location: 'Kochi',
      });

      expect(userUpdate).toHaveBeenCalledWith({
        where: { id: USER_ID },
        data: { location: 'Kochi' },
      });
    });
  });

  describe('saveStep1 profile picture', () => {
    it('stores the picture it is given', async () => {
      const avatarUrl = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
      await service.saveStep1(USER_ID, { avatarUrl });

      expect(userUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ avatarUrl }),
        }),
      );
    });

    it('null removes the picture', async () => {
      await service.saveStep1(USER_ID, { avatarUrl: null });

      expect(userUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ avatarUrl: null }),
        }),
      );
    });

    it('leaves the picture alone when the field is absent', async () => {
      await service.saveStep1(USER_ID, { location: 'Kochi' });

      const data = (
        userUpdate.mock.calls[0][0] as { data: Record<string, unknown> }
      ).data;
      expect('avatarUrl' in data).toBe(false);
    });
  });

  describe('saveStep2 blocks', () => {
    it('appends resume entries without deleting or updating existing rows', async () => {
      educationFindMany.mockResolvedValue([{ institutionName: 'Existing', startYear: 2020 }]);
      employmentFindMany.mockResolvedValue([{ organisationName: 'Acme', title: 'Engineer', startYear: 2021 }]);
      await service.saveStep2(USER_ID, {
        preserveIds: true, appendOnly: true,
        education: [{ institution: 'New College', level: 'master' }],
        experience: [{ organisation: 'New Employer', title: 'Intern' }],
      });
      expect(lockUser).toHaveBeenCalledTimes(1);
      expect(educationDeleteMany).not.toHaveBeenCalled();
      expect(employmentDeleteMany).not.toHaveBeenCalled();
      expect(educationUpdateMany).not.toHaveBeenCalled();
      expect(employmentUpdateMany).not.toHaveBeenCalled();
      expect(educationCreateMany).toHaveBeenCalledTimes(1);
      expect(employmentCreateMany).toHaveBeenCalledTimes(1);
    });

    it('rejects duplicate or over-limit append requests', async () => {
      educationFindMany.mockResolvedValue([{ institutionName: 'Existing College', startYear: 2020 }]);
      await expect(service.saveStep2(USER_ID, {
        appendOnly: true,
        education: [{ institution: ' existing   college ', level: 'bachelor', startYear: 2020 }],
      })).rejects.toMatchObject({ status: 409 });
      expect(educationCreateMany).not.toHaveBeenCalled();
      educationFindMany.mockResolvedValue(Array.from({ length: 10 }, (_, index) => ({ institutionName: `College ${index}`, startYear: null })));
      await expect(service.saveStep2(USER_ID, {
        appendOnly: true,
        education: [{ institution: 'New', level: 'bachelor' }],
      })).rejects.toMatchObject({ status: 409 });
      expect(educationDeleteMany).not.toHaveBeenCalled();
      expect(educationCreateMany).not.toHaveBeenCalled();
    });

    it('rejects duplicate employment entries and attempts to append existing IDs', async () => {
      employmentFindMany.mockResolvedValue([{ organisationName: 'Acme', title: 'Engineer', startYear: 2020 }]);
      await expect(service.saveStep2(USER_ID, {
        appendOnly: true,
        experience: [{ organisation: 'ACME', title: ' engineer ', startYear: 2020 }],
      })).rejects.toMatchObject({ status: 409 });
      await expect(service.saveStep2(USER_ID, {
        appendOnly: true,
        experience: [{ id: 'existing', organisation: 'Acme', title: 'Engineer' }],
      })).rejects.toMatchObject({ status: 400 });
      expect(employmentDeleteMany).not.toHaveBeenCalled();
      expect(employmentCreateMany).not.toHaveBeenCalled();
    });

    it('preserves selected row identities and verification when their institutions are unchanged', async () => {
      educationFindMany.mockResolvedValue([{ id: 'edu-1', institutionName: 'College', institutionId: null }]);
      employmentFindMany.mockResolvedValue([{ id: 'job-1', organisationName: 'Acme', organizationId: null, institutionId: null }]);
      await service.saveStep2(USER_ID, {
        preserveIds: true,
        education: [{ id: 'edu-1', institution: 'College', level: 'bachelor' }, { institution: 'New', level: 'master' }],
        experience: [{ id: 'job-1', organisation: 'Acme', title: 'Engineer' }],
      });

      expect(educationDeleteMany).toHaveBeenCalledWith({
        where: { userId: USER_ID, reviewState: 'active', OR: [{ source: 'manual' }], id: { notIn: ['edu-1'] } },
      });
      expect(employmentDeleteMany).toHaveBeenCalledWith({
        where: { userId: USER_ID, reviewState: 'active', OR: [{ source: 'manual' }], id: { notIn: ['job-1'] } },
      });
      expect(educationUpdateMany).toHaveBeenCalledWith(expect.objectContaining({
        where: expect.objectContaining({ id: 'edu-1', userId: USER_ID }),
        data: expect.not.objectContaining({ verifiedAt: null }),
      }));
      expect(employmentUpdateMany).toHaveBeenCalledWith(expect.objectContaining({
        where: expect.objectContaining({ id: 'job-1', userId: USER_ID }),
        data: expect.not.objectContaining({ verifiedAt: null }),
      }));
      expect(educationCreateMany).toHaveBeenCalledWith({ data: [expect.objectContaining({ institutionName: 'New' })] });
      expect(employmentCreateMany).not.toHaveBeenCalled();
    });

    it('clears verification when an institution or employer changes', async () => {
      educationFindMany.mockResolvedValue([{ id: 'edu-1', institutionName: 'College', institutionId: null }]);
      employmentFindMany.mockResolvedValue([{ id: 'job-1', organisationName: 'Acme', organizationId: null, institutionId: null }]);
      await service.saveStep2(USER_ID, {
        preserveIds: true,
        education: [{ id: 'edu-1', institution: 'Other', level: 'bachelor' }],
        experience: [{ id: 'job-1', organisation: 'Other', title: 'Engineer' }],
      });
      expect(educationUpdateMany).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({ verifiedAt: null, verifiedEmailHash: null }),
      }));
      expect(employmentUpdateMany).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({ verifiedAt: null, verifiedEmailHash: null }),
      }));
    });

    it('rejects duplicate or non-owned identifiers', async () => {
      await expect(service.saveStep2(USER_ID, {
        preserveIds: true,
        education: [{ id: 'edu-1', institution: 'A', level: 'bachelor' }, { id: 'edu-1', institution: 'B', level: 'master' }],
      })).rejects.toMatchObject({ status: 400 });
      expect(educationDeleteMany).not.toHaveBeenCalled();
      await expect(service.saveStep2(USER_ID, {
        preserveIds: true,
        experience: [{ id: 'other-user-job', organisation: 'Acme', title: 'Engineer' }],
      })).rejects.toMatchObject({ status: 409 });
      expect(employmentDeleteMany).not.toHaveBeenCalled();
    });

    it('rejects an entry changed concurrently instead of applying stale verification', async () => {
      educationFindMany.mockResolvedValue([{ id: 'edu-1', institutionName: 'College', institutionId: null }]);
      educationUpdateMany.mockResolvedValue({ count: 0 });
      await expect(service.saveStep2(USER_ID, {
        preserveIds: true,
        education: [{ id: 'edu-1', institution: 'College', level: 'bachelor' }],
      })).rejects.toMatchObject({ status: 409 });
    });

    it('replaces only the blocks that are present', async () => {
      await service.saveStep2(USER_ID, {
        education: [
          {
            institution: 'IITM',
            level: 'bachelor',
            degree: 'CSE',
            startYear: 2018,
            endYear: 2022,
          },
        ],
      });

      expect(educationDeleteMany).toHaveBeenCalledWith({
        where: { userId: USER_ID, reviewState: 'active', OR: [{ source: 'manual' }] },
      });
      expect(educationCreateMany).toHaveBeenCalledWith({
        data: [
          {
            userId: USER_ID,
            institutionName: 'IITM',
            institutionId: null,
            qualificationLevel: 'bachelor',
            degreeField: 'CSE',
            startYear: 2018,
            startMonth: null,
            endYear: 2022,
            endMonth: null,
            grade: null,
          },
        ],
      });
      expect(employmentDeleteMany).not.toHaveBeenCalled();
      expect(employmentCreateMany).not.toHaveBeenCalled();
    });

    it('keeps the rows of an omitted block (unticked persona keeps its data)', async () => {
      await service.saveStep2(USER_ID, { experience: [] });

      expect(educationDeleteMany).not.toHaveBeenCalled();
      expect(employmentDeleteMany).toHaveBeenCalledWith({
        where: { userId: USER_ID, reviewState: 'active', OR: [{ source: 'manual' }] },
      });
      expect(employmentCreateMany).not.toHaveBeenCalled();
    });

    it('stores nested projects exactly as sent (the read side drops malformed rows)', async () => {
      // Write-path contract: experience.projects is passed straight through
      // as the JSONB value - the write trusts the form's array - so whatever
      // the client sent reaches the column. Dropping junk is the read
      // side's job (presentSetup -> asProjectList), pinned in getSetup.
      const valid = {
        projectName: 'Campus Portal',
        projectRole: 'Frontend lead',
        techStack: 'Next.js',
        projectDescription: 'Student portal.',
        projectUrl: 'https://example.com/p',
        githubUrl: 'https://github.com/example/portal',
      };
      // Casting: the form's DTO validates rows at the HTTP edge; here the
      // JSONB write path must survive a malformed row and the read side
      // must be the layer that drops it.
      const junk = { no: 'name' } as never;
      await service.saveStep2(USER_ID, {
        experience: [
          {
            organisation: 'Acme',
            title: 'Engineer',
            projects: [valid, junk] as never,
          },
        ],
      });

      const experience = (
        employmentCreateMany.mock.calls[0][0] as { data: unknown[] }
      ).data;
      expect(experience).toHaveLength(1);
      expect(experience[0]).toMatchObject({
        organisationName: 'Acme',
        title: 'Engineer',
        projects: [valid, junk],
      });
    });

    it('stores several entries and their months', async () => {
      await service.saveStep2(USER_ID, {
        education: [
          {
            institution: 'IITM',
            level: 'bachelor',
            startYear: 2018,
            startMonth: 8,
            endYear: 2022,
            endMonth: 5,
          },
          {
            institution: 'IISc',
            level: 'master',
            startYear: 2022,
            startMonth: 8,
          },
        ],
        experience: [
          {
            organisation: 'Acme',
            title: 'Intern',
            startYear: 2021,
            startMonth: 6,
            endYear: 2021,
            endMonth: 8,
          },
          {
            organisation: 'Globex',
            title: 'Engineer',
            startYear: 2022,
            startMonth: 9,
          },
        ],
      });

      const education = (
        educationCreateMany.mock.calls[0][0] as { data: unknown[] }
      ).data;
      expect(education).toHaveLength(2);
      expect(education[0]).toMatchObject({
        startYear: 2018,
        startMonth: 8,
        endYear: 2022,
        endMonth: 5,
      });
      expect(education[1]).toMatchObject({
        startYear: 2022,
        startMonth: 8,
        endYear: null,
        endMonth: null,
      });

      const experience = (
        employmentCreateMany.mock.calls[0][0] as { data: unknown[] }
      ).data;
      expect(experience).toHaveLength(2);
      expect(experience[0]).toMatchObject({ startMonth: 6, endMonth: 8 });
      expect(experience[1]).toMatchObject({
        startMonth: 9,
        endYear: null,
        endMonth: null,
      });
    });

    it('refuses an end month before the start month in the same year', async () => {
      await expect(
        service.saveStep2(USER_ID, {
          experience: [
            {
              organisation: 'X',
              title: 'Y',
              startYear: 2022,
              startMonth: 9,
              endYear: 2022,
              endMonth: 3,
            },
          ],
        }),
      ).rejects.toMatchObject({ status: 400 });
      expect(employmentDeleteMany).not.toHaveBeenCalled();
    });

    it('accepts the same month, and a year-only entry that ends in the same year', async () => {
      await expect(
        service.saveStep2(USER_ID, {
          experience: [
            {
              organisation: 'A',
              title: 'B',
              startYear: 2022,
              startMonth: 5,
              endYear: 2022,
              endMonth: 5,
            },
            { organisation: 'C', title: 'D', startYear: 2022, endYear: 2022 },
          ],
        }),
      ).resolves.toBeDefined();
    });

    it('stores several entries and their months', async () => {
      await service.saveStep2(USER_ID, {
        education: [
          {
            institution: 'IITM',
            level: 'bachelor',
            startYear: 2018,
            startMonth: 8,
            endYear: 2022,
            endMonth: 5,
          },
          {
            institution: 'IISc',
            level: 'master',
            startYear: 2022,
            startMonth: 8,
          },
        ],
        experience: [
          {
            organisation: 'Acme',
            title: 'Intern',
            startYear: 2021,
            startMonth: 6,
            endYear: 2021,
            endMonth: 8,
          },
          {
            organisation: 'Globex',
            title: 'Engineer',
            startYear: 2022,
            startMonth: 9,
          },
        ],
      });

      const education = (
        educationCreateMany.mock.calls[0][0] as { data: unknown[] }
      ).data;
      expect(education).toHaveLength(2);
      expect(education[0]).toMatchObject({
        startYear: 2018,
        startMonth: 8,
        endYear: 2022,
        endMonth: 5,
      });
      expect(education[1]).toMatchObject({
        startYear: 2022,
        startMonth: 8,
        endYear: null,
        endMonth: null,
      });

      const experience = (
        employmentCreateMany.mock.calls[0][0] as { data: unknown[] }
      ).data;
      expect(experience).toHaveLength(2);
      expect(experience[0]).toMatchObject({ startMonth: 6, endMonth: 8 });
      expect(experience[1]).toMatchObject({
        startMonth: 9,
        endYear: null,
        endMonth: null,
      });
    });

    it('refuses an end month before the start month in the same year', async () => {
      await expect(
        service.saveStep2(USER_ID, {
          experience: [
            {
              organisation: 'X',
              title: 'Y',
              startYear: 2022,
              startMonth: 9,
              endYear: 2022,
              endMonth: 3,
            },
          ],
        }),
      ).rejects.toMatchObject({ status: 400 });
      expect(employmentDeleteMany).not.toHaveBeenCalled();
    });

    it('accepts the same month, and a year-only entry that ends in the same year', async () => {
      await expect(
        service.saveStep2(USER_ID, {
          experience: [
            {
              organisation: 'A',
              title: 'B',
              startYear: 2022,
              startMonth: 5,
              endYear: 2022,
              endMonth: 5,
            },
            { organisation: 'C', title: 'D', startYear: 2022, endYear: 2022 },
          ],
        }),
      ).resolves.toBeDefined();
    });

    it('refuses an end year before the start year', async () => {
      await expect(
        service.saveStep2(USER_ID, {
          education: [
            {
              institution: 'X',
              level: 'master',
              startYear: 2020,
              endYear: 2019,
            },
          ],
        }),
      ).rejects.toMatchObject({ status: 400 });
      expect(educationDeleteMany).not.toHaveBeenCalled();
    });
  });

  describe('checkUsernameAvailable', () => {
    it('reports taken when another account owns the handle', async () => {
      userFindFirst.mockResolvedValue({ id: 'someone-else' });

      await expect(
        service.checkUsernameAvailable(USER_ID, 'asha.k'),
      ).resolves.toEqual({ username: 'asha.k', available: false });
      expect(userFindFirst).toHaveBeenCalledWith({
        where: { username: 'asha.k', NOT: { id: USER_ID } },
        select: { id: true },
      });
    });

    it("reports the caller's own current username as available", async () => {
      await expect(
        service.checkUsernameAvailable(USER_ID, 'asha.k'),
      ).resolves.toEqual({ username: 'asha.k', available: true });
    });
  });

  describe('saveStep3', () => {
    it('stores languages as { language, level } and links on the user row', async () => {
      await service.saveStep3(USER_ID, {
        skills: ['react'],
        languages: [{ name: 'Tamil', level: 'native' }],
        linkedin: 'https://linkedin.com/in/asha',
      });

      expect(userUpdate).toHaveBeenCalledWith({
        where: { id: USER_ID },
        data: {
          skills: ['react'],
          languages: [{ language: 'Tamil', level: 'native' }],
          socialLinks: { linkedin: 'https://linkedin.com/in/asha' },
        },
      });
    });

    it('stores certifications as { name, issuer, year, credential_url }, and leaves the rest alone', async () => {
      await service.saveStep3(USER_ID, {
        certifications: [
          {
            name: 'AWS Cloud Practitioner',
            issuer: 'Amazon',
            year: 2025,
            credentialUrl: 'https://aws.amazon.com/v/1',
          },
          { name: 'NPTEL Python', issuer: 'IIT Madras' },
        ],
      });

      expect(userUpdate).toHaveBeenCalledWith({
        where: { id: USER_ID },
        data: {
          certifications: [
            {
              name: 'AWS Cloud Practitioner',
              issuer: 'Amazon',
              year: 2025,
              credential_url: 'https://aws.amazon.com/v/1',
            },
            {
              name: 'NPTEL Python',
              issuer: 'IIT Madras',
              year: null,
              credential_url: null,
            },
          ],
        },
      });
    });

    it('an empty list clears the certifications', async () => {
      await service.saveStep3(USER_ID, { certifications: [] });
      expect(userUpdate).toHaveBeenCalledWith({
        where: { id: USER_ID },
        data: { certifications: [] },
      });
    });

    describe('savePrivacy (visibility and contact privacy)', () => {
      const updated = () => {
        const call = userUpdate.mock.calls[0];
        return call ? (call[0] as { data: Record<string, unknown> }).data : {};
      };

      beforeEach(() => {
        userFindUnique.mockResolvedValue(freshUser());
      });

      it('saves a custom audience of groups and named people', async () => {
        await service.savePrivacy(USER_ID, {
          visibility: 'custom',
          visibilityAudience: ['college', 'work'],
          visibilityPeople: ['ravi.s'],
        });

        expect(updated()).toMatchObject({
          visibility: 'custom',
          visibilityAudience: ['college', 'work'],
          visibilityPeople: ['ravi.s'],
        });
      });

      it('refuses a custom profile that names nobody', async () => {
        await expect(
          service.savePrivacy(USER_ID, {
            visibility: 'custom',
            visibilityAudience: [],
          }),
        ).rejects.toMatchObject({ status: 400 });
        expect(userUpdate).not.toHaveBeenCalled();
      });

      it('clears the audience when the profile goes back to public or private', async () => {
        userFindUnique.mockResolvedValue(
          freshUser({
            visibility: 'custom',
            visibilityAudience: ['college'],
            visibilityPeople: ['ravi.s'],
          }),
        );
        await service.savePrivacy(USER_ID, { visibility: 'private' });

        expect(updated()).toMatchObject({
          visibility: 'private',
          visibilityAudience: [],
          visibilityPeople: [],
        });
      });

      it('keeps the saved audience when only one part of a custom choice changes', async () => {
        userFindUnique.mockResolvedValue(
          freshUser({
            visibility: 'custom',
            visibilityAudience: ['school'],
            visibilityPeople: [],
          }),
        );
        await service.savePrivacy(USER_ID, { visibilityPeople: ['ravi.s'] });

        expect(updated()).toMatchObject({
          visibility: 'custom',
          visibilityAudience: ['school'],
          visibilityPeople: ['ravi.s'],
        });
      });

      it('saves the contact-details switch on its own', async () => {
        await service.savePrivacy(USER_ID, { hideContactInfo: false });

        expect(updated()).toEqual({ hideContactInfo: false });
      });
    });

    it('clears the LinkedIn link when an empty value arrives', async () => {
      await service.saveStep3(USER_ID, { linkedin: '' });

      const updateArg = userUpdate.mock.calls[0]?.[0] as {
        data: { socialLinks: unknown };
      };
      expect(updateArg.data.socialLinks).toBe(Prisma.JsonNull);
    });

    it('an empty payload does not touch the row', async () => {
      await service.saveStep3(USER_ID, {});

      expect(userUpdate).not.toHaveBeenCalled();
    });
  });

  describe('getSetup', () => {
    it('maps the row back into the screen shape', async () => {
      userFindUnique.mockResolvedValue({
        username: 'asha.k',
        usernameChangedAt: null,
        location: 'Kochi',
        dateOfBirth: new Date('2001-05-14'),
        bio: 'About text',
        avatarUrl: 'https://lh3.googleusercontent.com/a/asha',
        accountRole: ['student'],
        skills: ['react'],
        languages: [{ language: 'Tamil', level: 'native' }],
        certifications: [
          {
            name: 'AWS Cloud Practitioner',
            issuer: 'Amazon',
            year: 2025,
            credential_url: 'https://aws.amazon.com/v/1',
          },
          { issuer: 'No name, so left out' },
        ],
        socialLinks: { linkedin: 'https://linkedin.com/in/asha' },
        portfolioUrl: 'https://asha.dev',
        educations: [
          {
            id: 'e1',
            institutionName: 'IITM',
            qualificationLevel: 'bachelor',
            degreeField: 'CSE',
            startYear: 2018,
            endYear: 2022,
            grade: null,
          },
        ],
        employment: [
          {
            id: 'x1',
            organisationName: 'Acme',
            title: 'Engineer',
            startYear: 2022,
            endYear: null,
          },
        ],
      });

      await expect(service.getSetup(USER_ID)).resolves.toMatchObject({
        username: 'asha.k',
        location: 'Kochi',
        dateOfBirth: '2001-05-14',
        about: 'About text',
        avatarUrl: 'https://lh3.googleusercontent.com/a/asha',
        personas: ['student'],
        education: [
          {
            id: 'e1',
            institution: 'IITM',
            page: null,
            level: 'bachelor',
            degree: 'CSE',
            startYear: 2018,
            endYear: 2022,
            grade: null,
          },
        ],
        experience: [
          {
            id: 'x1',
            organisation: 'Acme',
            page: null,
            title: 'Engineer',
            startYear: 2022,
            endYear: null,
            projects: [],
          },
        ],
        skills: ['react'],
        languages: [{ name: 'Tamil', level: 'native' }],
        certifications: [
          {
            name: 'AWS Cloud Practitioner',
            issuer: 'Amazon',
            year: 2025,
            credentialUrl: 'https://aws.amazon.com/v/1',
          },
        ],
        linkedin: 'https://linkedin.com/in/asha',
        portfolio: 'https://asha.dev',
      });
    });

    it('drops malformed project rows instead of trusting the column', async () => {
      const valid = {
        projectName: 'Campus Portal',
        projectRole: 'Frontend lead',
        techStack: 'Next.js',
        projectDescription: 'Student portal.',
        projectUrl: 'https://example.com/p',
        githubUrl: 'https://github.com/example/portal',
      };
      userFindUnique.mockResolvedValue({
        username: 'asha.k',
        usernameChangedAt: null,
        location: null,
        bio: null,
        avatarUrl: null,
        accountRole: null,
        skills: [],
        languages: [],
        certifications: [],
        socialLinks: {},
        portfolioUrl: null,
        educations: [],
        employment: [
          {
            id: 'x1',
            organisationName: 'Acme',
            title: 'Engineer',
            startYear: 2022,
            endYear: null,
            projects: [valid, { no: 'name' }, 'junk', 42],
          },
        ],
      });

      const presented = await service.getSetup(USER_ID);
      expect(presented.experience[0].projects).toEqual([valid]);
    });

    it('answers 404 when the account row is gone', async () => {
      userFindUnique.mockResolvedValue(null);

      await expect(service.getSetup(USER_ID)).rejects.toBeInstanceOf(
        HttpException,
      );
    });
  });

  describe('resume review of replaced values', () => {
    const IMPORT_ID = '11111111-1111-4111-8111-111111111111';
    const lastUpdateData = (): Record<string, unknown> => {
      const calls = userUpdate.mock.calls;
      const last = calls[calls.length - 1];
      if (!last) return {};
      return ((last[0] as { data?: Record<string, unknown> }).data ?? {}) as Record<string, unknown>;
    };
    const replacedUser = () => freshUser({
      id: USER_ID,
      bio: 'Correct resume summary',
      location: 'Trichy, Tamil Nadu',
      socialLinks: { linkedin: 'https://linkedin.com/in/jaison-abishek' },
      skills: ['Power BI', 'SQL'],
      resumeFieldSources: {
        bio: IMPORT_ID,
        location: IMPORT_ID,
        linkedin: IMPORT_ID,
        skills: IMPORT_ID,
      },
      legacyReview: {
        bio: { value: 'Old wrong summary', reason: 'legacy', importId: null },
        location: { value: 'Trichy, India', reason: 'legacy', importId: null },
        linkedin: { value: 'https://linkedin.com/in/mdsarjun2004', reason: 'legacy', importId: null },
        skills: { value: ['TypeScript', 'Go'], reason: 'legacy', importId: null },
      },
    });

    it('shows the preserved old value in review, not the current resume value', async () => {
      userFindUnique.mockResolvedValue(replacedUser());
      resumeImportFindFirst.mockResolvedValue({ id: IMPORT_ID, applied: {} });
      const review = await service.getResumeReview(USER_ID) as {
        fields: { field: string; value: unknown }[];
      };
      expect(review.fields.find((field) => field.field === 'about')?.value).toBe('Old wrong summary');
      expect(review.fields.find((field) => field.field === 'skills')?.value).toEqual(['TypeScript', 'Go']);
    });

    it('still displays the current resume value on setup while the old value is in review', async () => {
      userFindUnique.mockResolvedValue(replacedUser());
      resumeImportFindFirst.mockResolvedValue({ id: IMPORT_ID });
      const setup = await service.getSetup(USER_ID) as { about: string; skills: string[] };
      expect(setup.about).toBe('Correct resume summary');
      expect(setup.skills).toEqual(['Power BI', 'SQL']);
    });

    it('restores the old value when the owner keeps it', async () => {
      userFindUnique.mockResolvedValue(replacedUser());
      resumeImportFindFirst.mockResolvedValue({ id: IMPORT_ID });
      await service.applyResumeReview(USER_ID, { action: 'keep', fields: ['about'] });
      const data = lastUpdateData();
      expect(data.bio).toBe('Old wrong summary');
      expect(data.legacyReview).toEqual({ location: expect.any(Object), linkedin: expect.any(Object), skills: expect.any(Object) });
      expect(data.resumeFieldSources).not.toHaveProperty('bio');
    });

    it('keeps the current resume value when the owner discards the old one', async () => {
      userFindUnique.mockResolvedValue(replacedUser());
      resumeImportFindFirst.mockResolvedValue({ id: IMPORT_ID });
      await service.applyResumeReview(USER_ID, { action: 'discard', confirm: true, fields: ['about'] });
      const data = lastUpdateData();
      expect(data).not.toHaveProperty('bio');
      expect(data.legacyReview).not.toHaveProperty('bio');
    });
  });

  describe('date of birth (private)', () => {
    const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000);

    it('saves a valid date from step 1 as a plain date', async () => {
      userFindUnique.mockResolvedValue(freshUser({ dateOfBirth: null, createdAt: daysAgo(400) }));
      await service.saveStep1(USER_ID, { dateOfBirth: '2001-05-14' });
      expect(userUpdate).toHaveBeenCalledWith({
        where: { id: USER_ID },
        data: expect.objectContaining({ dateOfBirth: new Date('2001-05-14T00:00:00Z') }),
      });
    });

    it('refuses a day that does not exist or is in the future', async () => {
      userFindUnique.mockResolvedValue(freshUser({ dateOfBirth: null, createdAt: daysAgo(1) }));
      await expect(service.saveStep1(USER_ID, { dateOfBirth: '2001-02-30' })).rejects.toThrow();
      await expect(service.saveStep1(USER_ID, { dateOfBirth: '9999-01-01' })).rejects.toThrow();
      expect(userUpdate).not.toHaveBeenCalled();
    });

    it('lets the same date be saved again, but locks a different one after the first week', async () => {
      userFindUnique.mockResolvedValue(freshUser({ dateOfBirth: new Date('2010-01-01'), createdAt: daysAgo(30) }));
      await expect(service.saveStep1(USER_ID, { dateOfBirth: '2010-01-01' })).resolves.toBeDefined();
      await expect(service.saveStep1(USER_ID, { dateOfBirth: '1990-01-01' })).rejects.toThrow('locked');
    });

    it('leaves the date alone when the screen sends none', async () => {
      userFindUnique.mockResolvedValue(freshUser({ dateOfBirth: new Date('2010-01-01'), createdAt: daysAgo(30) }));
      await service.saveStep1(USER_ID, { location: 'Pune' });
      const [firstCall] = userUpdate.mock.calls;
      const data = (firstCall?.[0] as { data: Record<string, unknown> } | undefined)?.data ?? {};
      expect(data).not.toHaveProperty('dateOfBirth');
    });
  });
});
