/// <reference types="jest" />

// Loaded first so the DATABASE_URL check below sees real values locally.
// Without it every DB-backed test would silently skip on a laptop.
import 'dotenv/config';

import { randomUUID } from 'node:crypto';

import { Test, TestingModule } from '@nestjs/testing';

import { PrismaModule } from '../../libs/database/postgres/prisma.module';
import { PrismaService } from '../../libs/database/postgres/prisma.service';

const databaseUrl = process.env.DATABASE_URL;
const isCi =
  process.env.CI === 'true' ||
  process.env.GITHUB_ACTIONS === 'true' ||
  process.env.VERCEL === '1';

// "Fail in CI, skip local" - same rule as audit.service.spec: skipping these
// in CI would falsely mark the M2-4-01 unique-admin / unique-domain rules as
// proven when they are not.
if (!databaseUrl && isCi) {
  throw new Error(
    'organisation schema tests require DATABASE_URL. They prove the ' +
      'unique-admin and unique-domain rules; skipping them in CI would ' +
      'falsely mark M2-4-01 as finished.',
  );
}

if (!databaseUrl) {
  // eslint-disable-next-line no-console
  console.warn(
    '[org-schema.spec] DATABASE_URL not set - DB-backed tests are ' +
      'SKIPPED locally. They still run and must pass in CI.',
  );
}

const describeDb = databaseUrl ? describe : describe.skip;

/**
 * The three organisation queries from the M2-4-01 definition. They run
 * against the real indexes in iihub_test - a mock would prove nothing about
 * a partial unique index or a lower() expression.
 */
describeDb('organisation schema rules (M2-4-01)', () => {
  let module: TestingModule;
  let prisma: PrismaService;

  // Parallel workers + re-runs: every fixture gets random identifiers.
  const token = () => randomUUID().slice(0, 8);
  const createdUserIds: string[] = [];
  const createdOrgIds: string[] = [];
  const createdInstitutionIds: string[] = [];

  const newUser = async (tag: string) => {
    const user = await prisma.user.create({
      data: {
        fullName: `Org Schema ${tag}`,
        firstName: 'Org Schema',
        lastName: tag,
        // users.username is NOT NULL (M2-4-01): the CHECK allows only
        // a-z 0-9 . _, so the hyphens in the tag are dropped.
        username: `os${tag.replace(/[^a-z0-9._]/g, '')}${token()}`,
        email: `org-schema-${tag}-${token()}@iihub.test`,
        consentAt: new Date(),
        accountState: 'active',
      },
    });
    createdUserIds.push(user.id);
    return user;
  };

  const newOrg = async (domain: string) => {
    const org = await prisma.organization.create({
      data: {
        legalName: `Org Schema ${token()}`,
        domain,
        orgType: 'company',
        status: 'approved',
      },
    });
    createdOrgIds.push(org.id);
    return org;
  };

  const newInstitution = async (domain: string) => {
    const institution = await prisma.institution.create({
      data: {
        name: `Org Schema Institution ${token()}`,
        type: 'college',
        domain,
        status: 'approved',
      },
    });
    createdInstitutionIds.push(institution.institutionId);
    return institution;
  };

  const activeAdminCount = (orgId: string) =>
    prisma.orgMember.count({
      where: { orgId, role: 'admin', status: 'active' },
    });

  const activeInstitutionAdminCount = (institutionId: string) =>
    prisma.institutionMember.count({
      where: { institutionId, role: 'admin', status: 'active' },
    });

  beforeAll(async () => {
    module = await Test.createTestingModule({
      imports: [PrismaModule],
    }).compile();
    prisma = module.get(PrismaService);
  }, 60000);

  afterAll(async () => {
    if (prisma) {
      await prisma.orgMember.deleteMany({
        where: { orgId: { in: createdOrgIds } },
      });
      await prisma.institutionMember.deleteMany({
        where: { institutionId: { in: createdInstitutionIds } },
      });
      await prisma.organization.deleteMany({
        where: { id: { in: createdOrgIds } },
      });
      await prisma.institution.deleteMany({
        where: { institutionId: { in: createdInstitutionIds } },
      });
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }
    await module.close();
  });

  it('rejects a second active admin for one organisation, allows a replacement', async () => {
    const org = await newOrg(`one-admin-${token()}.test`);
    const first = await newUser('one-admin-a');
    const second = await newUser('one-admin-b');

    await prisma.orgMember.create({
      data: { orgId: org.id, userId: first.id, role: 'admin', status: 'active' },
    });

    // The partial unique index org_members_one_active_admin fires here.
    await expect(
      prisma.orgMember.create({
        data: {
          orgId: org.id,
          userId: second.id,
          role: 'admin',
          status: 'active',
        },
      }),
    ).rejects.toThrow();
    expect(await activeAdminCount(org.id)).toBe(1);

    // Once the first admin is no longer active the seat is free again.
    await prisma.orgMember.updateMany({
      where: { orgId: org.id, userId: first.id },
      data: { status: 'removed' },
    });
    await prisma.orgMember.create({
      data: {
        orgId: org.id,
        userId: second.id,
        role: 'admin',
        status: 'active',
        designation: 'Replacement Admin',
      },
    });
    expect(await activeAdminCount(org.id)).toBe(1);
  });

  it('open sign-up: several organisations may share a domain, and one may have none', async () => {
    const domain = `shared-domain-${token()}.test`;
    await newOrg(domain);
    // No unique index on lower(domain) any more (20261126100000): the
    // upper-case twin and a second organisation on the same domain both insert.
    await expect(newOrg(domain.toUpperCase())).resolves.toBeDefined();
    await expect(newOrg(domain)).resolves.toBeDefined();
    const rows = await prisma.organization.findMany({
      where: { domain: { equals: domain, mode: 'insensitive' } },
    });
    expect(rows).toHaveLength(3);
  });

  it('keeps one active admin per institution; institutions, too, may share a domain', async () => {
    const institution = await newInstitution(`inst-admin-${token()}.test`);
    const first = await newUser('inst-admin-a');
    const second = await newUser('inst-admin-b');

    await prisma.institutionMember.create({
      data: {
        institutionId: institution.institutionId,
        userId: first.id,
        role: 'admin',
        status: 'active',
      },
    });
    await expect(
      prisma.institutionMember.create({
        data: {
          institutionId: institution.institutionId,
          userId: second.id,
          role: 'admin',
          status: 'active',
        },
      }),
    ).rejects.toThrow();
    expect(
      await activeInstitutionAdminCount(institution.institutionId),
    ).toBe(1);

    // Open sign-up: a domain is a label, not a claim, so institutions may
    // share one with each other and with organisations.
    const domain = `inst-domain-${token()}.test`;
    await newInstitution(domain);
    await expect(newInstitution(domain.toUpperCase())).resolves.toBeDefined();
    await newOrg(domain);
  });
});
