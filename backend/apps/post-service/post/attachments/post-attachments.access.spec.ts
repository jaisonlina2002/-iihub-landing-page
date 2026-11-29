import { jest } from '@jest/globals';
import { BadRequestException } from '@nestjs/common';

import { ATTACHMENT_ERRORS, PostAttachmentsService } from './post-attachments.service';

/**
 * "Share on request only" is for documents on project, research and startup
 * posts. An image is part of the post itself; an event or a lab slot has no
 * IP to protect. Unit-level so it runs without Postgres.
 */
describe('PostAttachmentsService.setAccess: who may use "on request"', () => {
  const make = (contentType: string, postType: string) => {
    const row = { id: 'att-1', postId: 'p1', fileName: 'f', contentType, sizeBytes: 1, scanStatus: 'clean', access: 'open', storageRef: 'r' };
    const prisma = {
      postAttachment: {
        findFirst: jest.fn<() => Promise<unknown>>().mockResolvedValue(row),
        update: jest.fn<(args: { data: Record<string, unknown> }) => Promise<unknown>>(async ({ data }) => ({ ...row, ...data })),
      },
      post: { findFirst: jest.fn<() => Promise<unknown>>().mockResolvedValue({ postType }) },
    };
    const access = { findManageablePost: jest.fn<() => Promise<unknown>>().mockResolvedValue({ id: 'p1' }) };
    return { prisma, service: new PostAttachmentsService(prisma as never, access as never, {} as never) };
  };

  it('lets a project post share a document on request', async () => {
    const g = make('application/pdf', 'ug_stem_project');
    const view = await g.service.setAccess('u1', 'p1', 'att-1', 'on_request');
    expect(view.access).toBe('on_request');
  });

  it('refuses an image: it is shown in the post', async () => {
    const g = make('image/jpeg', 'ug_stem_project');
    await expect(g.service.setAccess('u1', 'p1', 'att-1', 'on_request')).rejects.toThrow(
      new BadRequestException(ATTACHMENT_ERRORS.ON_REQUEST_IMAGE),
    );
    expect(g.prisma.postAttachment.update).not.toHaveBeenCalled();
  });

  it('refuses a post type with nothing to protect (a lab slot, an event)', async () => {
    for (const postType of ['lab_resource', 'event']) {
      const g = make('application/pdf', postType);
      await expect(g.service.setAccess('u1', 'p1', 'att-1', 'on_request')).rejects.toThrow(ATTACHMENT_ERRORS.ON_REQUEST_TYPE);
    }
  });

  it('always lets a file go back to open', async () => {
    const g = make('image/jpeg', 'lab_resource');
    const view = await g.service.setAccess('u1', 'p1', 'att-1', 'open');
    expect(view.access).toBe('open');
  });
});
