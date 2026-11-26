import { describe, expect, it, jest, beforeAll, afterAll, beforeEach } from '@jest/globals';
import {
  CanActivate,
  ConflictException,
  ExecutionContext,
  ForbiddenException,
  INestApplication,
  NotFoundException,
  UnprocessableEntityException,
  ValidationPipe,
} from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';

import { PostsController } from './posts.controller';
import { InsufficientCreditsException, PostsService } from './posts.service';

/**
 * The drafts and publish routes over real HTTP, with the service replaced by a
 * stub: what is checked here is the wiring - which route answers, what the
 * request validation lets through, and the status code and body of each answer
 * (the contract Aakash's screens build on). The rules behind them are tested
 * against the database in posts.service.spec.ts.
 */

const USER = '3b6f2a4e-7f2c-4d8e-9a55-0e8f1c1d0a11';
const POST = '6c1f0f6e-2f0e-4c58-b0a0-9d6f1b7f3f10';

/** Stands in for the global SessionGuard: every request is signed in as USER. */
class FakeSessionGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    context.switchToHttp().getRequest().auth = { userId: USER, sessionId: 'session-1' };
    return true;
  }
}

const view = (overrides: Record<string, unknown> = {}) => ({
  id: POST,
  accountType: 'individual',
  postType: 'hackathon',
  status: 'draft',
  title: 'Smart Mobility Challenge',
  body: 'A description that is long enough.',
  details: {},
  version: 1,
  publishedAt: null,
  createdAt: '2026-10-29T10:00:00.000Z',
  updatedAt: '2026-10-29T10:00:00.000Z',
  ...overrides,
});

describe('Posts HTTP contract (M2-5-PST-05)', () => {
  let app: INestApplication;
  let http: App;
  const service = {
    createDraft: jest.fn<(...args: unknown[]) => Promise<unknown>>(),
    updateDraft: jest.fn<(...args: unknown[]) => Promise<unknown>>(),
    getPost: jest.fn<(...args: unknown[]) => Promise<unknown>>(),
    listDrafts: jest.fn<(...args: unknown[]) => Promise<unknown>>(),
    deletePost: jest.fn<(...args: unknown[]) => Promise<unknown>>(),
    publish: jest.fn<(...args: unknown[]) => Promise<unknown>>(),
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [PostsController],
      providers: [
        { provide: PostsService, useValue: service },
        { provide: APP_GUARD, useClass: FakeSessionGuard },
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    // The same pipe main.ts installs.
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();
    http = app.getHttpServer() as App;
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    Object.values(service).forEach((fn) => fn.mockReset());
  });

  describe('POST /api/posts/drafts', () => {
    it('creates a draft on the session user and answers { post }', async () => {
      service.createDraft.mockResolvedValue(view());

      const res = await request(http)
        .post('/api/posts/drafts')
        .send({ postType: 'hackathon', title: '  Smart Mobility Challenge  ', details: { tags: ['ev'] } })
        .expect(201);

      expect(res.body).toEqual({ post: view() });
      expect(service.createDraft).toHaveBeenCalledWith(USER, {
        postType: 'hackathon',
        title: 'Smart Mobility Challenge', // trimmed
        details: { tags: ['ev'] },
      });
    });

    it('needs only a post type, and rejects an unknown one', async () => {
      service.createDraft.mockResolvedValue(view());
      await request(http).post('/api/posts/drafts').send({ postType: 'thesis' }).expect(201);

      const bad = await request(http).post('/api/posts/drafts').send({ postType: 'poem' }).expect(400);
      expect(JSON.stringify(bad.body.message)).toContain('postType must be one of');
    });

    it('never accepts an account id or a balance from the client', async () => {
      await request(http)
        .post('/api/posts/drafts')
        .send({ postType: 'thesis', accountId: POST, balance: 99 })
        .expect(400);
      expect(service.createDraft).not.toHaveBeenCalled();
    });

    it('refuses a title or description over the limit', async () => {
      await request(http).post('/api/posts/drafts').send({ postType: 'thesis', title: 'x'.repeat(256) }).expect(400);
      await request(http).post('/api/posts/drafts').send({ postType: 'thesis', body: 'x'.repeat(5001) }).expect(400);
      expect(service.createDraft).not.toHaveBeenCalled();
    });
  });

  describe('GET /api/posts/drafts', () => {
    it('is the draft list, not a post called "drafts"', async () => {
      service.listDrafts.mockResolvedValue({ drafts: [view()], total: 1 });

      const res = await request(http).get('/api/posts/drafts?limit=5&offset=10').expect(200);

      expect(res.body).toEqual({ drafts: [view()], total: 1 });
      expect(service.listDrafts).toHaveBeenCalledWith(USER, { limit: 5, offset: 10 });
      expect(service.getPost).not.toHaveBeenCalled();
    });

    it('rejects a limit that is not a number', async () => {
      await request(http).get('/api/posts/drafts?limit=lots').expect(400);
    });
  });

  describe('GET /api/posts/:postId', () => {
    it('answers { post } for the session user', async () => {
      service.getPost.mockResolvedValue(view());
      const res = await request(http).get(`/api/posts/${POST}`).expect(200);
      expect(res.body).toEqual({ post: view() });
      expect(service.getPost).toHaveBeenCalledWith(USER, POST);
    });

    it('rejects an id that is not a UUID before touching the service', async () => {
      await request(http).get('/api/posts/not-an-id').expect(400);
      expect(service.getPost).not.toHaveBeenCalled();
    });

    it('answers 404 for a post that is not the caller\'s', async () => {
      service.getPost.mockRejectedValue(new NotFoundException('Post not found'));
      await request(http).get(`/api/posts/${POST}`).expect(404);
    });
  });

  describe('PATCH /api/posts/:postId', () => {
    it('needs expectedVersion, and passes the edit through with it', async () => {
      service.updateDraft.mockResolvedValue(view({ version: 2, title: 'New title' }));

      await request(http).patch(`/api/posts/${POST}`).send({ title: 'New title' }).expect(400);
      expect(service.updateDraft).not.toHaveBeenCalled();

      const res = await request(http)
        .patch(`/api/posts/${POST}`)
        .send({ expectedVersion: 1, title: 'New title' })
        .expect(200);
      expect(res.body.post.version).toBe(2);
      expect(service.updateDraft).toHaveBeenCalledWith(USER, POST, { expectedVersion: 1, title: 'New title' });
    });

    it('answers 409 when the draft changed elsewhere', async () => {
      service.updateDraft.mockRejectedValue(new ConflictException('This draft was changed somewhere else.'));
      await request(http).patch(`/api/posts/${POST}`).send({ expectedVersion: 1 }).expect(409);
    });

    it('rejects a version that is not a positive whole number', async () => {
      await request(http).patch(`/api/posts/${POST}`).send({ expectedVersion: 0 }).expect(400);
      await request(http).patch(`/api/posts/${POST}`).send({ expectedVersion: 1.5 }).expect(400);
    });
  });

  describe('DELETE /api/posts/:postId', () => {
    it('answers 204 with no body when one of the account\'s posts is deleted', async () => {
      service.deletePost.mockResolvedValue(undefined);
      const res = await request(http).delete(`/api/posts/${POST}`).expect(204);
      expect(res.text).toBe('');
      expect(service.deletePost).toHaveBeenCalledWith(USER, POST);
    });

    it('answers 403 when the post belongs to somebody else', async () => {
      service.deletePost.mockRejectedValue(new ForbiddenException('You can delete only your own post.'));
      await request(http).delete(`/api/posts/${POST}`).expect(403);
    });
  });

  describe('POST /api/posts/:postId/publish', () => {
    it('answers 200 with the post and charged: true', async () => {
      service.publish.mockResolvedValue({ post: view({ status: 'published' }), charged: true });
      const res = await request(http).post(`/api/posts/${POST}/publish`).expect(200);
      expect(res.body).toEqual({ post: view({ status: 'published' }), charged: true });
      expect(service.publish).toHaveBeenCalledWith(USER, POST, { notifyStudents: undefined });
    });

    it('answers 402 with the code and the balance when there are no credits', async () => {
      service.publish.mockRejectedValue(new InsufficientCreditsException(0));
      const res = await request(http).post(`/api/posts/${POST}/publish`).expect(402);
      expect(res.body).toMatchObject({ code: 'insufficient_credits', balance: 0 });
    });

    it('answers 422 naming the missing fields', async () => {
      service.publish.mockRejectedValue(
        new UnprocessableEntityException({ message: 'This post is not complete enough to publish.', missing: ['body'] }),
      );
      const res = await request(http).post(`/api/posts/${POST}/publish`).expect(422);
      expect(res.body.missing).toEqual(['body']);
    });

    it('refuses anything but the notify option: the client never sets the cost', async () => {
      service.publish.mockResolvedValue({ post: view({ status: 'published' }), charged: false });
      await request(http).post(`/api/posts/${POST}/publish`).send({ creditCost: 0 }).expect(400);
      expect(service.publish).not.toHaveBeenCalled();
    });

    it('passes "Notify my students" and its types through', async () => {
      service.publish.mockResolvedValue({ post: view({ status: 'published' }), charged: true });
      await request(http)
        .post(`/api/posts/${POST}/publish`)
        .send({ notifyStudents: { types: ['alumni'] } })
        .expect(200);
      expect(service.publish).toHaveBeenCalledWith(USER, POST, { notifyStudents: { types: ['alumni'] } });
    });
  });
});
