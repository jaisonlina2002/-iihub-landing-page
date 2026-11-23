# test

Test set-up shared by the backend test suites: global start-up and tear-down, and helpers.

## What is inside

| Name | What it is |
|---|---|
| `audits/` | Repo-wide checks that scan every service: no raw SQL injection risks, the post and organisation schema rules. |
| `support/` | Helpers the backend tests share: database and MongoDB set-up, fakes. |
| `app.e2e-spec.ts` | App e2e spec. |
| `jest-e2e.json` | Configuration. |


_Keep this file current when you add, move or remove files here._
