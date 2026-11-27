import 'dotenv/config';

import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, expect, it, jest } from '@jest/globals';
import { INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';

import { AuditModule } from '../../../libs/audit/audit.module';
import { REDIS_CLIENT } from '../../../libs/cache/redis.constants';
import { RedisModule } from '../../../libs/cache/redis.module';
import { EventsModule } from '../../../libs/events/events.module';
import { MetricsModule } from '../../../libs/metrics/metrics.module';
import { describeWithDatabaseAndRedis } from '../../../test/support/integration-gates';
import { PrismaModule } from '../../../libs/database/postgres/prisma.module';
import { PrismaService } from '../../../libs/database/postgres/prisma.service';
import { NotificationsGateway } from '../../notification-service/notifications/notifications.gateway';
import { PostModule } from '../../post-service/post/post.module';
import { SearchPrivacyService } from './search-privacy.service';

const describeStack = describeWithDatabaseAndRedis('Search privacy recheck');

describeStack('SearchPrivacyService (real database)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let privacy: SearchPrivacyService;

  const tag = randomUUID().replace(/-/g, '').slice(0, 8);
  const email = (n: string) => `sp-${tag}-${n}@iihub.test`;
  const createdUserIds: string[] = [];
  const createdPostIds: string[] = [];
  const createdOrgIds: string[] = [];

  const mkUser = async (n: string, data: Record<string, unknown> = {}) => {
    const u = await prisma.user.create({
      data: {
        fullName: `SP ${n}`,
        firstName: 'SP',
        lastName: n,
        username: `sp${tag}${n}`.slice(0, 30),
        email: email(n),
        consentAt: new Date(),
        accountType: 'individual',
        accountState: 'active',
        visibility: 'public',
        dateOfBirth: new Date('1995-01-01T00:00:00.000Z'),
        ...data,
      } as any,
    });
    createdUserIds.push(u.id);
    return u;
  };

  let viewer: any;
  let publicUser: any;
  let privateUser: any;
  let privateConnectedUser: any;
  let suspendedUser: any;
  let deletedUser: any;
  let blockedByViewer: any;
  let blockedViewer: any;
  let minorUser: any;
  let postAuthor: any;
  let post: any;
  let deletedPost: any;
  let unpublishedPost: any;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        PrismaModule,
        AuditModule,
        MetricsModule,
        EventsModule,
        RedisModule,
        PostModule,
      ],
      providers: [SearchPrivacyService],
    })
      .overrideProvider(REDIS_CLIENT)
      .useValue({ get: jest.fn(), set: jest.fn(), incr: jest.fn(), expire: jest.fn(), ttl: jest.fn(), del: jest.fn() })
      .overrideProvider(NotificationsGateway)
      .useValue({ emitToUser: jest.fn() })
      .compile();
    app = moduleRef.createNestApplication();
    await app.init();
    prisma = app.get(PrismaService);
    privacy = app.get(SearchPrivacyService);

    viewer = await mkUser('viewer');
    publicUser = await mkUser('public', { location: 'Pune', accountRole: ['student'] });
    privateUser = await mkUser('private', { visibility: 'private', location: 'Mumbai', accountRole: ['student'] });
    privateConnectedUser = await mkUser('privconn', { visibility: 'private', location: 'Delhi', accountRole: ['student'] });
    suspendedUser = await mkUser('suspended', { accountState: 'suspended' });
    deletedUser = await mkUser('deleted', { deletedAt: new Date() });
    blockedByViewer = await mkUser('blocked1');
    blockedViewer = await mkUser('blocked2');
    minorUser = await mkUser('minor', { dateOfBirth: new Date('2012-01-01T00:00:00.000Z') });
    postAuthor = await mkUser('author');

    await prisma.userEmployment.create({
      data: { userId: privateUser.id, title: 'Engineer', organisationName: 'Acme', startYear: 2024 } as any,
    });
    await prisma.userEmployment.create({
      data: { userId: privateConnectedUser.id, title: 'Designer', organisationName: 'Beta', startYear: 2023 } as any,
    });
    await prisma.userConnection.create({
      data: { requesterId: viewer.id, addresseeId: blockedByViewer.id, status: 'blocked' } as any,
    });
    await prisma.userConnection.create({
      data: { requesterId: blockedViewer.id, addresseeId: viewer.id, status: 'blocked' } as any,
    });
    await prisma.userConnection.create({
      data: { requesterId: viewer.id, addresseeId: privateConnectedUser.id, status: 'accepted' } as any,
    });

    post = await prisma.post.create({
      data: {
        postType: 'ug_stem_project',
        title: 'Hello',
        body: 'World',
        accountType: 'individual',
        accountId: postAuthor.id,
        authorId: postAuthor.id,
        status: 'published',
        publishedAt: new Date(),
      } as any,
    });
    createdPostIds.push(post.id);
    deletedPost = await prisma.post.create({
      data: {
        postType: 'ug_stem_project',
        title: 'Gone',
        body: 'World',
        accountType: 'individual',
        accountId: postAuthor.id,
        authorId: postAuthor.id,
        status: 'published',
        publishedAt: new Date(),
        deletedAt: new Date(),
      } as any,
    });
    createdPostIds.push(deletedPost.id);
    unpublishedPost = await prisma.post.create({
      data: {
        postType: 'ug_stem_project',
        title: 'Draft',
        body: 'World',
        accountType: 'individual',
        accountId: postAuthor.id,
        authorId: postAuthor.id,
        status: 'draft',
      } as any,
    });
    createdPostIds.push(unpublishedPost.id);
  }, 60_000);

  afterAll(async () => {
    await prisma.post.deleteMany({ where: { id: { in: createdPostIds } } }).catch(() => undefined);
    await prisma.userConnection.deleteMany({
      where: {
        OR: [
          { requesterId: { in: createdUserIds } },
          { addresseeId: { in: createdUserIds } },
        ],
      } as any,
    }).catch(() => undefined);
    await prisma.userEmployment.deleteMany({ where: { userId: { in: createdUserIds } } as any }).catch(() => undefined);
    await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } }).catch(() => undefined);
    await prisma.organization.deleteMany({ where: { id: { in: createdOrgIds } } }).catch(() => undefined);
    await app?.close();
  });

  it('drops suspended, deleted and blocked people (blocked in either direction)', async () => {
    const hits = [
      { id: publicUser.id, fullName: publicUser.fullName, username: publicUser.username, avatarUrl: null, location: 'Pune', personas: [] },
      { id: suspendedUser.id, fullName: suspendedUser.fullName, username: suspendedUser.username, avatarUrl: null, location: null, personas: [] },
      { id: deletedUser.id, fullName: deletedUser.fullName, username: deletedUser.username, avatarUrl: null, location: null, personas: [] },
      { id: blockedByViewer.id, fullName: blockedByViewer.fullName, username: blockedByViewer.username, avatarUrl: null, location: null, personas: [] },
      { id: blockedViewer.id, fullName: blockedViewer.fullName, username: blockedViewer.username, avatarUrl: null, location: null, personas: [] },
    ];
    const out = await privacy.recheckPeople(viewer.id, hits);
    expect(out.map((h) => h.id)).toEqual([publicUser.id]);
  });

  it('applies profileView: private profile returns card only, connected viewer gets more', async () => {
    const hits = [
      { id: privateUser.id, fullName: privateUser.fullName, username: privateUser.username, avatarUrl: null, location: 'Mumbai', personas: ['student'] },
      { id: privateConnectedUser.id, fullName: privateConnectedUser.fullName, username: privateConnectedUser.username, avatarUrl: null, location: 'Delhi', personas: ['student'] },
    ];
    const out = await privacy.recheckPeople(viewer.id, hits);
    expect(out).toHaveLength(2);

    const card = out.find((h) => h.id === privateUser.id);
    expect(card).toMatchObject({ id: privateUser.id, location: null, personas: [] });
    expect(card).toHaveProperty('headline');

    const full = out.find((h) => h.id === privateConnectedUser.id);
    expect(full).toMatchObject({ id: privateConnectedUser.id, location: 'Delhi', personas: ['student'] });
  });

  it('recomputes age from DOB; DB decides, not the index flag', async () => {
    const hits = [
      {
        id: minorUser.id,
        fullName: minorUser.fullName,
        username: minorUser.username,
        avatarUrl: null,
        location: 'X',
        personas: ['student'],
        minor: false,
      },
    ];
    const signedOut = await privacy.recheckPeople(null, hits);
    expect(signedOut).toEqual([]);

    const signedIn = await privacy.recheckPeople(viewer.id, hits);
    expect(signedIn).toHaveLength(1);
    expect(signedIn[0]).toMatchObject({ id: minorUser.id, location: null, personas: [] });
  });

  it('applies post-visibility: drops deleted and unpublished posts', async () => {
    const hits = [
      { id: post.id, postType: 'ug_stem_project', title: 'Hello', excerpt: 'World', publishedAt: post.publishedAt, author: { displayName: 'A', avatarUrl: null, username: 'a' } },
      { id: deletedPost.id, postType: 'ug_stem_project', title: 'Gone', excerpt: 'World', publishedAt: deletedPost.publishedAt, author: { displayName: 'A', avatarUrl: null, username: 'a' } },
      { id: unpublishedPost.id, postType: 'ug_stem_project', title: 'Draft', excerpt: 'World', publishedAt: null, author: { displayName: 'A', avatarUrl: null, username: 'a' } },
    ];
    const out = await privacy.recheckPosts(viewer.id, hits);
    expect(out.map((h) => h.id)).toEqual([post.id]);
  });
});
