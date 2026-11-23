# support

Helpers the backend tests share: database and MongoDB set-up, fakes.

## What is inside

| Name | What it is |
|---|---|
| `attachment-fixtures.ts` | Exports `PDF`, `PNG`, `JPG`, `WEBP`, `EXE`... |
| `integration-gates.ts` | "Fail in CI, skip local" for specs that need real infrastructure - the same rule audit.service.spec and the session specs follow. |
| `jest-global-setup.ts` | Jest globalSetup: per-run, per-worker test databases (C.1). |
| `jest-global-teardown.ts` | Drops the per-run worker databases created by jest-global-setup.ts. |
| `notifications-table.ts` | Test helper: reads and writes the MongoDB notifications collection with the same small filter shapes the suites used against the old PostgreSQL table (userId, type, actor |
| `session-test-support.ts` | Exports `describeWithRedis`, `useTestClock` |
| `test-db-env.ts` | Jest setupFiles - runs before every test file, before the suites' own `import 'dotenv/config'`. |


_Keep this file current when you add, move or remove files here._
