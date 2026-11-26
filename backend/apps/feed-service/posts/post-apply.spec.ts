import { describe, expect, it, jest } from '@jest/globals';

import { NotificationType } from '../../notification-service/notifications/notification-types';
import type { NotificationsService } from '../../notification-service/notifications/notifications.service';
import type { PrismaService } from '../../../libs/database/postgres/prisma.service';
import { EngagementService } from './engagement.service';

const POST_AUTHOR = '00000000-0000-4000-8000-0000000000a1';
const APPLICANT = '00000000-0000-4000-8000-0000000000a2';
const POST = '00000000-0000-4000-8000-0000000000c3';

type Application = { postId: string; applicantId: string; status?: string; note?: string };

/**
 * Prisma, just enough for the Apply button: one post, one application table.
 */
function setup(opts: { postType?: string; authorId?: string; existing?: boolean; accountType?: string } = {}) {
  const applications: Application[] = [];
  if (opts.existing) applications.push({ postId: POST, applicantId: APPLICANT });
  const prisma = {
    // The viewer's institution scope (post-visibility): none, so every post read here is public.
    institutionAssociation: { findMany: async () => [] }, institutionMember: { findMany: async () => [] },
    post: {
      findFirst: jest.fn(async () => ({
        id: POST,
        authorId: opts.authorId ?? POST_AUTHOR,
        title: 'UI/UX design intern',
        postType: opts.postType ?? 'internship_opening',
        accountType: opts.accountType ?? 'individual',
      })),
    },
    postApplication: {
      findUnique: jest.fn(async ({ where }: { where: { postId_applicantId: { postId: string; applicantId: string } } }) =>
        applications.find(
          (a) =>
            a.postId === where.postId_applicantId.postId &&
            a.applicantId === where.postId_applicantId.applicantId,
        ) ?? null,
      ),
      create: jest.fn(async ({ data }: { data: Application }) => {
        applications.push(data);
        return { id: 'app-1', ...data };
      }),
      findMany: jest.fn(async () => applications.map((a) => ({ postId: a.postId }))),
    },
  };
  // Typed with its argument, so the recorded calls can be read back below.
  const write = jest.fn(async (_input: { userId: string; type: string; title: string; body?: string }) => ({}));
  const notifications = {
    write,
    writeMany: jest.fn(async () => 0),
    eventIdFor: (...parts: string[]) => parts.join('|'),
  };
  const service = new EngagementService(
    prisma as unknown as PrismaService,
    notifications as unknown as NotificationsService,
  );
  return { service, prisma, write, notifications, applications };
}

describe('applying to an opening', () => {
  it('tells the post author that someone is interested, and the applicant that it went through', async () => {
    const { service, write } = setup();

    await expect(service.applyToPost(APPLICANT, POST)).resolves.toEqual({
      applied: true,
      alreadyApplied: false,
    });

    const author = write.mock.calls.find(([i]) => i.userId === POST_AUTHOR);
    expect(author?.[0]).toMatchObject({
      type: NotificationType.APPLICATION_REQUEST,
      title: 'Someone is interested in applying to your post',
    });
    const applicant = write.mock.calls.find(([i]) => i.userId === APPLICANT);
    expect(applicant?.[0]).toMatchObject({
      type: NotificationType.APPLICATION_REQUEST,
      title: 'Application request sent',
    });
  });

  it('sends nothing the second time: the request is already in', async () => {
    const { service, write, prisma } = setup({ existing: true });

    await expect(service.applyToPost(APPLICANT, POST)).resolves.toEqual({
      applied: true,
      alreadyApplied: true,
    });
    expect(prisma.postApplication.create).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
  });

  it('refuses a post that is not an opening, and your own post', async () => {
    const { service } = setup({ postType: 'ug_stem_project' });
    await expect(service.applyToPost(APPLICANT, POST)).rejects.toThrow(
      'This post is not an opening you can apply to.',
    );

    const own = setup({ authorId: APPLICANT });
    await expect(own.service.applyToPost(APPLICANT, POST)).rejects.toThrow('This is your own post.');
  });

  it('stores a one-click application as submitted, with no note', async () => {
    const { service, prisma } = setup();
    await service.applyToPost(APPLICANT, POST);
    expect(prisma.postApplication.create).toHaveBeenCalledWith({
      data: { postId: POST, applicantId: APPLICANT, status: 'submitted' },
    });
  });

  it("leaves an organisation's or institution's opening to the full resume application", async () => {
    for (const accountType of ['organization', 'institution']) {
      const { service, prisma } = setup({ accountType });
      await expect(service.applyToPost(APPLICANT, POST)).rejects.toThrow(
        'Apply to this post with your resume from the post itself.',
      );
      expect(prisma.postApplication.create).not.toHaveBeenCalled();
    }
  });

  it('says which of the posts the reader has already applied to', async () => {
    const { service } = setup({ existing: true });
    await expect(service.appliedPosts(APPLICANT, [POST, 'other'])).resolves.toEqual(new Set([POST]));
  });
});

describe('the Apply tab with the applicant’s details', () => {
  const details = {
    name: 'Asha Rao',
    qualification: 'B.Tech',
    experience: '2 years of embedded systems',
    message: 'I built a similar sensor for my final year project.',
  };

  it('works on individual and organisation openings alike, saving the details as the application note', async () => {
    for (const accountType of ['individual', 'organization', 'institution']) {
      const { service, prisma } = setup({ accountType });
      await expect(service.applyWithDetails(APPLICANT, POST, details)).resolves.toEqual({
        applied: true,
        alreadyApplied: false,
      });
      expect(prisma.postApplication.create).toHaveBeenCalledWith({
        data: {
          postId: POST,
          applicantId: APPLICANT,
          status: 'submitted',
          note: expect.stringContaining('Name: Asha Rao'),
        },
      });
    }
  });

  it('sends everything the applicant typed straight to the post author', async () => {
    const { service, write } = setup();
    await service.applyWithDetails(APPLICANT, POST, details);

    const author = write.mock.calls.find(([i]) => i.userId === POST_AUTHOR);
    expect(author?.[0]).toMatchObject({
      type: NotificationType.APPLICATION_REQUEST,
      title: 'Someone is interested in applying to your post',
    });
    for (const value of Object.values(details)) expect(author?.[0].body).toContain(value);
    expect(author?.[0].body).toContain('Qualification: B.Tech');
    expect(author?.[0].body).toContain('Experience: 2 years of embedded systems');
    expect(author?.[0].body).toContain('Message: I built a similar sensor for my final year project.');
  });

  it('still refuses a post that is not an opening, your own post, and a second submit', async () => {
    const notOpening = setup({ postType: 'ug_stem_project' });
    await expect(notOpening.service.applyWithDetails(APPLICANT, POST, details)).rejects.toThrow(
      'This post is not an opening you can apply to.',
    );
    const own = setup({ authorId: APPLICANT });
    await expect(own.service.applyWithDetails(APPLICANT, POST, details)).rejects.toThrow('This is your own post.');
    const again = setup({ existing: true });
    await expect(again.service.applyWithDetails(APPLICANT, POST, details)).resolves.toEqual({
      applied: true,
      alreadyApplied: true,
    });
    expect(again.write).not.toHaveBeenCalled();
  });
});
