/// <reference types="jest" />

import 'dotenv/config';

import { randomUUID } from 'node:crypto';

import { Test, TestingModule } from '@nestjs/testing';

import { isEventSubject, type EventEnvelope } from '../contracts/events';
import { PrismaModule } from '../database/postgres/prisma.module';
import { PrismaService } from '../database/postgres/prisma.service';
import { EventOutboxService, MAX_ATTEMPTS, OUTBOX_RETENTION_DAYS } from './event-outbox.service';
import { EVENT_PUBLISHER_NOT_CONFIGURED, type EventPublisher } from './event-publisher';
import { ProcessedEventsService } from './processed-events.service';

describe('event subjects', () => {
  it('accepts i2hub.<service>.<entity>.<verb>.v<N> and nothing else', () => {
    expect(isEventSubject('i2hub.post.post.published.v1')).toBe(true);
    expect(isEventSubject('i2hub.identity.account.deleted.v2')).toBe(true);
    expect(isEventSubject('i2hub.post.published.v1')).toBe(false); // no entity
    expect(isEventSubject('i2hub.post.post.published')).toBe(false); // no version
    expect(isEventSubject('other.post.post.published.v1')).toBe(false);
    expect(isEventSubject('i2hub.Post.post.published.v1')).toBe(false);
    expect(isEventSubject('i2hub.post.post.>.v1')).toBe(false);
  });
});

const databaseUrl = process.env.DATABASE_URL;
const isCi = process.env.CI === 'true' || process.env.GITHUB_ACTIONS === 'true';
if (!databaseUrl && isCi) throw new Error('event tests require DATABASE_URL.');
const describeDb = databaseUrl ? describe : describe.skip;

class FakePublisher implements EventPublisher {
  sent: EventEnvelope[] = [];
  failNext = 0;
  configured = true;
  isConfigured() {
    return this.configured;
  }
  async publish(event: EventEnvelope) {
    if (!this.configured) throw new Error(EVENT_PUBLISHER_NOT_CONFIGURED);
    if (this.failNext > 0) {
      this.failNext -= 1;
      throw new Error('bus down');
    }
    this.sent.push(event);
  }
}

describeDb('event outbox and idempotent consumers', () => {
  let moduleRef: TestingModule;
  let prisma: PrismaService;
  let outbox: EventOutboxService;
  let processed: ProcessedEventsService;
  const tag = randomUUID();
  const subject = 'i2hub.test.thing.happened.v1';

  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [PrismaModule],
      providers: [EventOutboxService, ProcessedEventsService],
    }).compile();
    prisma = moduleRef.get(PrismaService);
    outbox = moduleRef.get(EventOutboxService);
    processed = moduleRef.get(ProcessedEventsService);
  });

  beforeEach(async () => {
    // Other suites may leave pending rows; only this suite's subject is checked.
    await prisma.eventOutbox.deleteMany({ where: { subject } });
  });

  afterAll(async () => {
    await prisma.eventOutbox.deleteMany({ where: { subject } });
    await prisma.processedEvent.deleteMany({ where: { consumer: 'test-consumer' } });
    await moduleRef.close();
  });

  const mine = (p: FakePublisher) => p.sent.filter((e) => e.subject === subject);

  it('keeps the event only when the transaction commits', async () => {
    await expect(
      prisma.$transaction(async (tx) => {
        await outbox.add({ subject, payload: { tag, n: 1 } }, tx);
        throw new Error('rollback');
      }),
    ).rejects.toThrow('rollback');
    await prisma.$transaction((tx) => outbox.add({ subject, payload: { tag, n: 2 }, requestId: 'req-1' }, tx));

    const rows = await prisma.eventOutbox.findMany({ where: { subject } });
    expect(rows.map((r) => (r.payload as { n: number }).n)).toEqual([2]);
    expect(rows[0].requestId).toBe('req-1');
  });

  it('refuses a subject that breaks the naming rule', async () => {
    await expect(outbox.add({ subject: 'post.published', payload: {} })).rejects.toThrow(/must look like/);
  });

  it('publishes each event once with its row id, and marks it published', async () => {
    const id = await outbox.add({ subject, payload: { tag } });
    const bus = new FakePublisher();
    await outbox.dispatch(bus);
    await outbox.dispatch(bus);

    expect(mine(bus).map((e) => e.id)).toEqual([id]);
    expect(mine(bus)[0].payload).toEqual({ tag });
    const row = await prisma.eventOutbox.findUniqueOrThrow({ where: { id } });
    expect(row.status).toBe('published');
    expect(row.publishedAt).not.toBeNull();
  });

  it('waits and retries when the bus fails, then gives up after the last attempt', async () => {
    const id = await outbox.add({ subject, payload: { tag } });
    const bus = new FakePublisher();
    bus.failNext = 1;
    await outbox.dispatch(bus);
    let row = await prisma.eventOutbox.findUniqueOrThrow({ where: { id } });
    expect(row.status).toBe('pending');
    expect(row.attempts).toBe(1);
    expect(row.nextAttemptAt.getTime()).toBeGreaterThan(Date.now());

    await prisma.eventOutbox.update({ where: { id }, data: { attempts: MAX_ATTEMPTS - 1, nextAttemptAt: new Date() } });
    bus.failNext = 1;
    await outbox.dispatch(bus);
    row = await prisma.eventOutbox.findUniqueOrThrow({ where: { id } });
    expect(row.status).toBe('failed');
  });

  it('leaves rows untouched when no bus is configured', async () => {
    const id = await outbox.add({ subject, payload: { tag } });
    const bus = new FakePublisher();
    bus.configured = false;
    expect(await outbox.dispatch(bus)).toBe(0);
    const row = await prisma.eventOutbox.findUniqueOrThrow({ where: { id } });
    expect(row.status).toBe('pending');
    expect(row.attempts).toBe(0);
  });

  it('deletes published rows after the retention window, never pending ones', async () => {
    const old = new Date(Date.now() - (OUTBOX_RETENTION_DAYS + 1) * 86_400_000);
    const published = await outbox.add({ subject, payload: {} });
    const pending = await outbox.add({ subject, payload: {} });
    await prisma.eventOutbox.update({ where: { id: published }, data: { status: 'published', createdAt: old } });
    await prisma.eventOutbox.update({ where: { id: pending }, data: { createdAt: old } });
    await outbox.purge();
    expect(await prisma.eventOutbox.findUnique({ where: { id: published } })).toBeNull();
    expect(await prisma.eventOutbox.findUnique({ where: { id: pending } })).not.toBeNull();
  });

  it('applies a redelivered event once, and retries one whose change failed', async () => {
    const eventId = randomUUID();
    let runs = 0;
    expect(await processed.once('test-consumer', eventId, async () => void (runs += 1))).toBe(true);
    expect(await processed.once('test-consumer', eventId, async () => void (runs += 1))).toBe(false);
    expect(runs).toBe(1);

    const failing = randomUUID();
    await expect(processed.once('test-consumer', failing, async () => { throw new Error('boom'); })).rejects.toThrow('boom');
    expect(await processed.once('test-consumer', failing, async () => void (runs += 1))).toBe(true);
    expect(runs).toBe(2);
  });
});
