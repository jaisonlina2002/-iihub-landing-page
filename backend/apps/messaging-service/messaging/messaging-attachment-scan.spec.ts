import { describe, expect, it, jest } from '@jest/globals';
import { Readable } from 'node:stream';

import { MessagingAttachmentScanService } from './messaging-attachment-scan.service';

describe('MessagingAttachmentScanService', () => {
  const row = {
    id: '11111111-1111-4111-8111-111111111111',
    conversation_id: '22222222-2222-4222-8222-222222222222',
    storage_ref: '33333333-3333-4333-8333-333333333333',
    uploader_id: '44444444-4444-4444-8444-444444444444',
    scan_attempts: 1,
    created_at: new Date(),
  };

  function makeMocks(verdict: 'clean' | 'infected') {
    const prisma = {
      $queryRaw: jest.fn<() => Promise<typeof row[]>>().mockResolvedValue([row]),
      messageAttachment: {
        updateMany: jest.fn<(...args: unknown[]) => Promise<{ count: number }>>().mockResolvedValue({ count: 1 }),
        findMany: jest.fn<(...args: unknown[]) => Promise<unknown[]>>().mockResolvedValue([]),
        deleteMany: jest.fn<(...args: unknown[]) => Promise<{ count: number }>>().mockResolvedValue({ count: 0 }),
      },
    };
    const storage = {
      exists: jest.fn<(area: string, key: string) => Promise<boolean>>().mockImplementation(async (area) => area === 'quarantine'),
      read: jest.fn<(area: string, key: string) => Promise<Readable>>().mockImplementation(async () => Readable.from(Buffer.from('hello'))),
      move: jest.fn<(key: string, from: string, to: string) => Promise<void>>().mockResolvedValue(undefined),
      remove: jest.fn<(area: string, key: string) => Promise<void>>().mockResolvedValue(undefined),
    };
    const scanner = {
      scan: jest.fn<(...args: unknown[]) => Promise<unknown>>().mockResolvedValue(verdict),
      scanWithEvidence: jest.fn<(...args: unknown[]) => Promise<unknown>>().mockResolvedValue(
        verdict === 'clean'
          ? { verdict: 'clean', detection: null, engine: 'ClamAV' }
          : { verdict: 'infected', detection: 'Eicar-Test-Signature', engine: 'ClamAV' },
      ),
    };
    const audit = { logAction: jest.fn<(...args: unknown[]) => Promise<void>>().mockResolvedValue(undefined) };
    return { prisma, storage, scanner, audit };
  }

  it('moves clean chat attachments from quarantine to clean', async () => {
    const { prisma, storage, scanner, audit } = makeMocks('clean');
    const svc = new MessagingAttachmentScanService(prisma as never, storage as never, scanner as never, audit as never);
    const out = await svc.scanDue();
    expect(out.get(row.id)).toBe('clean');
    expect(storage.move).toHaveBeenCalledWith(row.storage_ref, 'quarantine', 'clean');
    expect(prisma.messageAttachment.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ scanStatus: 'clean' }),
      }),
    );
  });

  it('moves infected chat attachments from quarantine to infected and logs audit', async () => {
    const { prisma, storage, scanner, audit } = makeMocks('infected');
    const svc = new MessagingAttachmentScanService(prisma as never, storage as never, scanner as never, audit as never);
    const out = await svc.scanDue();
    expect(out.get(row.id)).toBe('infected');
    expect(storage.move).toHaveBeenCalledWith(row.storage_ref, 'quarantine', 'infected');
    expect(audit.logAction).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'attachment_infected',
        entityType: 'message_attachment',
        entityId: row.id,
      }),
    );
  });
});
