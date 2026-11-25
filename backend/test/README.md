# test

Test set-up shared by the backend test suites: global start-up and tear-down, and helpers.

## What is inside

| Name | What it is |
|---|---|
| `audits/` | Repo-wide checks that scan every service: no raw SQL injection risks, the post and organisation schema rules. |
| `support/` | Helpers the backend tests share: database and MongoDB set-up, fakes. |
| `app.e2e-spec.ts` | App e2e spec. |
| `jest-e2e.json` | Configuration. |
| `jest-db-safety.config.cjs` | Isolated Jest configuration for database-free cleanup safety tests. |

Run the isolated tests from `backend/` with
`NODE_OPTIONS=--experimental-vm-modules npx jest --config test/jest-db-safety.config.cjs --runInBand`.

_Keep this file current when you add, move or remove files here._
