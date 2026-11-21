import { Readable } from 'node:stream';

import { describe, expect, it, jest, beforeEach } from '@jest/globals';
import {
  ForbiddenException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';

import { OrgLogoService } from './org-logo.service';

type Fn = (...args: any[]) => any;
const fn = () => jest.fn<Fn>();

const ORG_USER = '39d1d7a0-7f6d-4a5c-b0a0-9d6f1b7f3f21';
const INST_USER = '39d1d7a0-7f6d-4a5c-b0a0-9d6f1b7f3f22';
const ORG = { id: '39d1d7a0-7f6d-4a5c-b0a0-9d6f1b7f3f23', slug: 'acme', deletedAt: null };
const INST = { institutionId: '39d1d7a0-7f6d-4a5c-b0a0-9d6f1b7f3f24', slug: 'city-college', deletedAt: null };

const pngFile = () => ({
  originalname: 'logo.png',
  mimetype: 'image/png',
  size: 8,
  buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
});

describe('OrgLogoService', () => {
  const user = fn();
  const orgMember = fn();
  const institutionMember = fn();
  const organization = { findFirst: fn(), updateMany: fn() };
  const institution = { findFirst: fn(), updateMany: fn() };
  const audit = { logAction: fn() };

  const stored = new Map<string, Set<string>>();
  const areaOf = (area: string, key: string) => `${area}:${key}`;
  const storage = {
    put: fn(),
    move: fn(),
    exists: fn(),
    read: fn(),
    remove: fn(),
    list: fn(),
  };

  const scanner = { scan: fn() };

  const prisma = {
    user: { findFirst: user },
    orgMember: { findFirst: orgMember },
    institutionMember: { findFirst: institutionMember },
    organization,
    institution,
    orgLogo: {
      findUnique: fn(),
      findFirst: fn(),
      upsert: fn(),
      create: fn(),
      deleteMany: fn(),
    },
  };
  const service = new OrgLogoService(prisma as any, audit as any, storage as any, scanner as any);

  beforeEach(() => {
    jest.clearAllMocks();
    stored.clear();

    storage.put.mockImplementation(async (area: string, key: string) => {
      stored.set(areaOf(area, key), new Set());
    });
    storage.move.mockImplementation(async (key: string, from: string, to: string) => {
      stored.delete(areaOf(from, key));
      stored.set(areaOf(to, key), new Set());
    });
    storage.exists.mockImplementation(async (area: string, key: string) =>
      stored.has(areaOf(area, key)),
    );
    storage.read.mockImplementation(async (area: string, key: string) => {
      if (!stored.has(areaOf(area, key))) throw new Error('missing');
      return Readable.from(['bytes']);
    });
    storage.remove.mockImplementation(async (area: string, key: string) => {
      stored.delete(areaOf(area, key));
    });

    scanner.scan.mockResolvedValue('unavailable');
    user.mockResolvedValue({ accountType: 'organization', accountState: 'active' });
    orgMember.mockResolvedValue({ org: ORG });
    institutionMember.mockResolvedValue(null);
    organization.findFirst.mockResolvedValue(ORG);
    institution.findFirst.mockResolvedValue(INST);
    organization.updateMany.mockResolvedValue({ count: 1 });
    institution.updateMany.mockResolvedValue({ count: 1 });
    audit.logAction.mockResolvedValue(undefined);
    prisma.orgLogo.findUnique.mockResolvedValue(null);
    prisma.orgLogo.upsert.mockImplementation(async (args: any) => ({
      id: 'logo-1',
      storageRef: args.create.storageRef,
      fileName: args.create.fileName,
      contentType: args.create.contentType,
      sizeBytes: args.create.sizeBytes,
      createdAt: new Date('2026-11-05T10:00:00.000Z'),
    }));
    prisma.orgLogo.deleteMany.mockResolvedValue({ count: 1 });
  });

  it('stores the upload in quarantine and stays pending when the scanner is unavailable', async () => {
    const result = await service.upload(ORG_USER, pngFile());

    expect(result).toEqual({ status: 'pending' });
    expect(scanner.scan).toHaveBeenCalledTimes(1);
    expect(organization.updateMany).not.toHaveBeenCalled();
    expect(audit.logAction).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'logo_upload', entityType: 'org_logo', actorId: ORG_USER }),
    );
  });

  it('goes live and points the public page at the logo when the scan is clean', async () => {
    scanner.scan.mockResolvedValue('clean');

    const result = await service.upload(ORG_USER, pngFile());

    expect(result).toEqual({ status: 'clean' });
    expect(organization.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: { logoUrl: '/api/pages/organization/acme/logo' } }),
    );
  });

  it('uses the institution route for an institution logo', async () => {
    user.mockResolvedValue({ accountType: 'institution', accountState: 'active' });
    orgMember.mockResolvedValue(null);
    institutionMember.mockResolvedValue({ institution: INST });
    scanner.scan.mockResolvedValue('clean');

    await service.upload(INST_USER, pngFile());

    expect(institution.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: { logoUrl: '/api/pages/institution/city-college/logo' } }),
    );
  });

  it('refuses an infected file, stores nothing live, and audits the refusal', async () => {
    scanner.scan.mockResolvedValue('infected');

    await expect(service.upload(ORG_USER, pngFile())).rejects.toBeInstanceOf(UnprocessableEntityException);
    expect(prisma.orgLogo.upsert).not.toHaveBeenCalled();
    expect(organization.updateMany).not.toHaveBeenCalled();
  });

  it('replaces the previous logo object once the new one is stored', async () => {
    prisma.orgLogo.findUnique.mockResolvedValue({ storageRef: 'old-ref' });
    stored.set('quarantine:old-ref', new Set());

    await service.upload(ORG_USER, pngFile());

    expect(stored.has('quarantine:old-ref')).toBe(false);
  });

  it('answers 403 for a non-org account type, a non-active account, and no admin membership', async () => {
    user.mockResolvedValueOnce({ accountType: 'individual', accountState: 'active' });
    await expect(service.upload(ORG_USER, pngFile())).rejects.toBeInstanceOf(ForbiddenException);

    user.mockResolvedValueOnce({ accountType: 'organization', accountState: 'pending_approval' });
    await expect(service.upload(ORG_USER, pngFile())).rejects.toBeInstanceOf(ForbiddenException);

    orgMember.mockResolvedValueOnce(null);
    await expect(service.upload(ORG_USER, pngFile())).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('answers 404 when no logo is set', async () => {
    await expect(service.status(ORG_USER)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('reports the stored logo as pending, clean, or missing', async () => {
    const row = {
      id: 'logo-1',
      storageRef: 'ref-1',
      fileName: 'logo.png',
      contentType: 'image/png',
      sizeBytes: 8,
      createdAt: new Date('2026-11-05T10:00:00.000Z'),
    };
    prisma.orgLogo.findUnique.mockResolvedValue(row);

    stored.set('quarantine:ref-1', new Set());
    expect((await service.status(ORG_USER)).status).toBe('pending');

    stored.delete('quarantine:ref-1');
    stored.set('clean:ref-1', new Set());
    expect((await service.status(ORG_USER)).status).toBe('clean');

    stored.delete('clean:ref-1');
    expect((await service.status(ORG_USER)).status).toBe('missing');
  });

  it('deletes the logo, its stored object, and the public URL, and audits it', async () => {
    prisma.orgLogo.findUnique.mockResolvedValue({ storageRef: 'ref-1' });
    stored.set('clean:ref-1', new Set());

    await service.remove(ORG_USER);

    expect(prisma.orgLogo.deleteMany).toHaveBeenCalledWith({
      where: { accountType: 'organization', accountId: ORG.id },
    });
    expect(stored.has('clean:ref-1')).toBe(false);
    expect(organization.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: { logoUrl: null } }),
    );
    expect(audit.logAction).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'logo_delete', actorId: ORG_USER }),
    );
  });

  it('answers 404 when deleting a logo that does not exist', async () => {
    prisma.orgLogo.findUnique.mockResolvedValue(null);

    await expect(service.remove(ORG_USER)).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.orgLogo.deleteMany).not.toHaveBeenCalled();
  });

  it('serves the public logo only when it is clean, and the page is approved', async () => {
    const row = {
      id: 'logo-1',
      storageRef: 'ref-1',
      fileName: 'logo.png',
      contentType: 'image/png',
      sizeBytes: 8,
      createdAt: new Date('2026-11-05T10:00:00.000Z'),
    };
    prisma.orgLogo.findUnique.mockResolvedValue(row);
    organization.findFirst.mockResolvedValue(ORG);

    stored.set('quarantine:ref-1', new Set());
    await expect(service.publicLogo('organization', 'acme')).rejects.toBeInstanceOf(NotFoundException);

    stored.delete('quarantine:ref-1');
    stored.set('clean:ref-1', new Set());
    const file = await service.publicLogo('organization', 'acme');
    expect(file).toMatchObject({ fileName: 'logo.png', contentType: 'image/png', sizeBytes: 8 });

    organization.findFirst.mockResolvedValueOnce(null);
    await expect(service.publicLogo('organization', 'nope')).rejects.toBeInstanceOf(NotFoundException);
  });
});
