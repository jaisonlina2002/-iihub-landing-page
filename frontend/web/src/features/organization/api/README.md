# api

Calls to organization-service: organisation profile, pages, people, logos, departments and courses.

## What is inside

| Name | What it is |
|---|---|
| `academic.ts` | The institution's academic lists (departments and courses & programmes), read and written through the one session the organisation workspace runs on. |
| `affiliations.ts` | Exports `PageKind`, `PageRef`, `PersonOnPage`, `PeoplePage`, `AdminPerson`... |
| `associations.ts` | A person's institution links and the institution side: requests, invites, the Student Directory and student details. |
| `logo.ts` | The organisation/institution logo: status, upload and removal. |
| `org.ts` | Internal API client for the ORGANISATION track (M2-4-12). |
| `orgProfile.ts` | Client for the organisation / institute profile (`GET` and `PUT /api/org/profile`). |
| `pages.ts` | Exports `PageListItem`, `pageHref`, `pageInitials`, `parsePageList`, `fetchPageList` |
| `public.ts` | Exports `fetchPublicCover` |

Tests: 2 file(s) next to the code they test (`*.spec.ts`, `*.test.ts(x)`).


_Keep this file current when you add, move or remove files here._
