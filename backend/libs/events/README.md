# events

Events between services: a transactional outbox, published to NATS JetStream,
and idempotent consumers. The design is in `docs/architecture/system-design.md`.

## What is inside

| Name | What it is |
|---|---|
| `event-outbox.service.ts` | `add(event, tx)`: write an event in the same transaction as the change. `dispatch()`: claim due rows (SKIP LOCKED), publish, mark published; retries with growing waits, gives up after 8 tries. `purge()`: deletes published and failed rows after 7 days. |
| `event-publisher.ts` | `NatsEventPublisher`: connects on first use (`NATS_URL`, `NATS_TOKEN`), creates or updates the stream `I2HUB_EVENTS` (subjects `i2hub.>`, 7 days, 2 GB), publishes with the row id as message id so a repeat is dropped. Off when `NATS_URL` is unset. |
| `event-dispatcher.worker.ts` | Publishes the outbox every second and purges every 6 hours. Worker role only (`runsBackgroundWork()`). |
| `processed-events.service.ts` | `once(consumer, eventId, apply)`: runs a consumer's change and records the event id in one transaction, so a redelivered event is applied once. Rows kept 30 days. |
| `events.module.ts` | Global module; registered in `apps/platform/app.module.ts`. |

Tests: 1 file(s) next to the code they test (`*.spec.ts`, `*.test.ts(x)`).

## How to publish an event

```ts
await this.prisma.$transaction(async (tx) => {
  const post = await tx.post.update(...);
  await this.events.add({ subject: 'i2hub.post.post.published.v1', payload: { postId: post.id, authorId: post.authorId }, requestId }, tx);
});
```

- Subject: `i2hub.<service>.<entity>.<verb>.v<N>` (`libs/contracts/events.ts`). Only the owning service publishes it.
- Payload: ids and the facts a consumer needs. No secrets, as little personal data as possible.
- Order is best effort. A consumer must not depend on strict order.

## Facts

- **PostgreSQL tables used:** `event_outbox`, `processed_events` (migration `20261121100000_event_outbox`)
- **Background work:** `event-dispatcher.worker.ts` (async container)
- **Personal data:** payloads can name people; outbox rows are deleted 7 days after publishing, the stream keeps 7 days.


_Keep this file current when you add, move or remove files here._
