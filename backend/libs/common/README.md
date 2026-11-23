# common

Small generic helpers used by many modules (allowed origins, paging, age, slugs).

## What is inside

| Name | What it is |
|---|---|
| `ip-location/` | City lookup from the shortened IP network, for the signed-in devices list. |
| `age.ts` | Exports `MIN_AGE`, `MAX_AGE_YEARS`, `DOB_EDIT_WINDOW_DAYS`, `parseDateOfBirth`, `ageOn`... |
| `app-role.ts` | Which part of the backend this container runs, from APP_ROLE. |
| `cors-origins.ts` | The browser origins allowed to call the API with credentials, from CORS_ORIGINS (comma separated; staging sets https://<WEB_HOST>). |
| `keyset-cursor.ts` | Exports `encodeCursor`, `decodeCursor` |

Tests: 3 file(s) next to the code they test (`*.spec.ts`, `*.test.ts(x)`).


_Keep this file current when you add, move or remove files here._
