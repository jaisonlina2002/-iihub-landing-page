# libs

Code shared by the services. A library never depends on a service.

## What is inside

| Name | What it is |
|---|---|
| `audit/` | Writes audit_log rows: who did what, when, from where. |
| `cache/` | The Redis client and the one list of key prefixes. |
| `common/` | Small generic helpers used by many modules (allowed origins, paging, age, slugs). |
| `contracts/` | Types shared between services: the event envelope and subject rule (`events.ts`). |
| `database/` | Database clients: PostgreSQL through Prisma (postgres/) and MongoDB (mongo/). |
| `events/` | Events between services: the transactional outbox, the NATS JetStream dispatcher and idempotent consumers. |
| `mail/` | Sending email: the outbox table, the worker that sends it, templates and the daily digest. |
| `metrics/` | Search and indexer counts and timings for Prometheus, on a separate internal port. Never query text or user ids. |
| `rate-limit/` | Request limits: per user when signed in, per IP address when not. |
| `search/` | The OpenSearch client: settings, health, index creation and versioned bulk writes, with a circuit breaker. Off when `OPENSEARCH_URL` is unset. |
| `storage/` | Saving and reading uploaded files (local disk in development, object storage in production) and the virus scan. |


_Keep this file current when you add, move or remove files here._
