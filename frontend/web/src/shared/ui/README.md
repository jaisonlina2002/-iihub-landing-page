# ui

Generic UI pieces with no product logic: buttons, menus, icons, avatar, select, skeleton.

## What is inside

| Name | What it is |
|---|---|
| `Avatar.tsx` | Component: avatar. |
| `BackButton.tsx` | Shared back button with in-app history support and parent fallback. |
| `Glyph.tsx` | A small outline icon from one SVG path, shared by the signed-in screens. |
| `IconButton.tsx` | Component: icon button. |
| `MoreMenu.tsx` | Component: more menu. |
| `Select.tsx` | Component: select. |
| `Skeleton.tsx` | Component: skeleton. |
| `UploadScanStatus.tsx` | Neutral upload/file status (spinner + Uploading/Loading, Uploaded, error states). No virus/scan wording. |
| `VerifiedTick.tsx` | The small verified tick beside a name (a person's proved work email, or a verified organisation), and the sign-up hint `VERIFIED_EMAIL_HINT`. |
| `icons.ts` | Outline icon paths (24px grid), drawn by <Glyph>. |
| `inAppHistory.ts` | Utilities to track and query same-origin in-app history in sessionStorage. |

Tests: 4 file(s) next to the code they test (`*.spec.ts`, `*.test.ts(x)`).


_Keep this file current when you add, move or remove files here._
