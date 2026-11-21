# libs

Code shared by the services. A library never depends on a service.

## What is inside

| Name | What it is |
|---|---|
| `audit/` | Writes audit_log rows: who did what, when, from where. |
| `cache/` | The Redis client and the one list of key prefixes. |
| `common/` | Small generic helpers used by many modules (allowed origins, paging, age, slugs). |
| `contracts/` | Types shared between services (to be filled): event payloads and request/response shapes. |
| `database/` | Database clients: PostgreSQL through Prisma (postgres/) and MongoDB (mongo/). |
| `events/` | Events between services (to be filled): NATS JetStream publishing and the outbox, when services are carved out. |
| `mail/` | Sending email: the outbox table, the worker that sends it, templates and the daily digest. |
| `observability/` | Metrics and tracing set-up (to be filled). |
| `rate-limit/` | Request limits: per user when signed in, per IP address when not. |
| `security/` | Shared security (to be filled): the session guard and permission checks move here from identity-service when the gateway token check (RS256/JWKS) arrives. |
| `storage/` | Saving and reading uploaded files (local disk in development, object storage in production) and the virus scan. |


_Keep this file current when you add, move or remove files here._
