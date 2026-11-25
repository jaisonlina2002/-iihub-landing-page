# support

Helpers the backend tests share: database and MongoDB set-up, fakes.

## What is inside

| Name | What it is |
|---|---|
| `attachment-fixtures.ts` | Exports `PDF`, `PNG`, `JPG`, `WEBP`, `EXE`... |
| `integration-gates.ts` | "Fail in CI, skip local" for specs that need real infrastructure - the same rule audit.service.spec and the session specs follow. |
| `jest-global-setup.ts` | Jest globalSetup: per-run, per-worker test databases (C.1). |
| `jest-global-teardown.ts` | Removes the current run's attachment directory; leaves databases untouched. |
| `notifications-table.ts` | Test helper: reads and writes the MongoDB notifications collection with the same small filter shapes the suites used against the old PostgreSQL table (userId, type, actor |
| `session-test-support.ts` | Exports `describeWithRedis`, `useTestClock` |
| `test-db-env.ts` | Jest setupFiles - runs before every test file, before the suites' own `import 'dotenv/config'`. |
| `test-db-safety.ts` | Strict test database names, cleanup authorization, and per-server ownership registry. |
| `test-db-safety.spec.ts` | Database-free tests for test database cleanup safeguards. |
| `test-db-cleanup.spec.ts` | Mocked cleanup boundary and override tests; never connects to databases. |

Database termination and automatic deletion are disabled, including stale-run
cleanup. Databases and registry records accumulate and remain for manual review
and cleanup. A template with active connections cannot be cloned and setup fails.
PostgreSQL records are created after successful database creation. MongoDB
worker names are recorded only after checking that they do not already exist;
setup fails if the check or registration fails. The registry records names and
server addresses, not credentials. It does not establish database identity or
prove that a database has not been replaced after registration. In particular,
MongoDB's availability check and its lazy database creation are not atomic.

_Keep this file current when you add, move or remove files here._
